#!/usr/bin/env python3
"""Pick (or create) an iOS simulator whose name matches a regex; print its UDID.
usage: pick-sim.py '<regex>'   e.g. '^iPhone SE' or '^iPad'
Prefers an existing available device; otherwise creates one from the newest matching device type."""
import json
import re
import subprocess
import sys

pattern = re.compile(sys.argv[1])


def simctl(*args):
    return subprocess.check_output(["xcrun", "simctl", *args], text=True)


devices = json.loads(simctl("list", "devices", "available", "-j"))["devices"]
found = []
for runtime, rows in devices.items():
    if "iOS" not in runtime:
        continue
    for row in rows:
        if row.get("isAvailable") and pattern.search(row.get("name", "")):
            found.append((runtime, row["name"], row["udid"]))
if found:
    found.sort()
    runtime, name, udid = found[-1]
    print(f"existing: {name} on {runtime}", file=sys.stderr)
    print(udid)
    sys.exit(0)

types = json.loads(simctl("list", "devicetypes", "-j"))["devicetypes"]
matching = [t for t in types if pattern.search(t["name"])]
if not matching:
    sys.exit(f"no simulator device type matches {sys.argv[1]}")
runtimes = [r for r in json.loads(simctl("list", "runtimes", "available", "-j"))["runtimes"] if r.get("platform", "iOS") == "iOS" and r.get("isAvailable")]
if not runtimes:
    sys.exit("no iOS runtime available")
runtime = sorted(runtimes, key=lambda r: [int(x) for x in re.findall(r"\d+", r["version"])])[-1]
dtype = matching[0]
udid = simctl("create", f"ci-{dtype['name']}", dtype["identifier"], runtime["identifier"]).strip()
print(f"created: {dtype['name']} on {runtime['name']}", file=sys.stderr)
print(udid)
