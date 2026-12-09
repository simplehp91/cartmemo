import { useEffect, useState } from 'react';
import { Keyboard, useWindowDimensions } from 'react-native';

/** Reading column cap. Phones fill the width; on tablets the content is a centered column this wide. */
export const MAX_CONTENT_WIDTH = 720;

export interface LayoutInfo {
  width: number;
  /** Width of the content column after the cap. */
  contentWidth: number;
  /** 600dp and up: tablets and large foldables. */
  isTablet: boolean;
  /** Under 360dp wide: iPhone SE / small Android. */
  isCompact: boolean;
  /** Side padding of the content column. */
  gutter: number;
  fontScale: number;
}

export function layoutFor(width: number, fontScale: number): LayoutInfo {
  const isTablet = width >= 600;
  const isCompact = width < 360;
  return {
    width,
    contentWidth: Math.min(width, MAX_CONTENT_WIDTH),
    isTablet,
    isCompact,
    gutter: isTablet ? 28 : isCompact ? 14 : 20,
    fontScale,
  };
}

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
