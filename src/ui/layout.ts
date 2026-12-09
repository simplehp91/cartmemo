import { useEffect, useState } from 'react';
import { Keyboard, useWindowDimensions } from 'react-native';
import { layoutFor, type LayoutInfo } from './layoutMath';

export { MAX_CONTENT_WIDTH } from './layoutMath';
export type { LayoutInfo } from './layoutMath';

export function useLayout(): LayoutInfo {
  const { width, fontScale } = useWindowDimensions();
  return layoutFor(width, fontScale);
}

export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}
