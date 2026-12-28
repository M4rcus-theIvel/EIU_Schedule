import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import type { AppTheme } from '../theme.ts';

export function AmbientBackdrop({ theme }: { theme: AppTheme }) {
  const [c1, c2, c3, c4] = theme.orbColors;
  const o1 = theme.isDark ? 0.62 : 0.42;
  const o2 = theme.isDark ? 0.48 : 0.30;
  const o3 = theme.isDark ? 0.46 : 0.28;
  const o4 = theme.isDark ? 0.32 : 0.22;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={theme.bgBase}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 860"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id="eiuOrb1" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={c1} stopOpacity={o1} />
            <Stop offset="55%" stopColor={c1} stopOpacity={o1 * 0.28} />
            <Stop offset="100%" stopColor={c1} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="eiuOrb2" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={c2} stopOpacity={o2} />
            <Stop offset="55%" stopColor={c2} stopOpacity={o2 * 0.26} />
            <Stop offset="100%" stopColor={c2} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="eiuOrb3" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={c3} stopOpacity={o3} />
            <Stop offset="55%" stopColor={c3} stopOpacity={o3 * 0.24} />
            <Stop offset="100%" stopColor={c3} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="eiuOrb4" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={c4} stopOpacity={o4} />
            <Stop offset="55%" stopColor={c4} stopOpacity={o4 * 0.22} />
            <Stop offset="100%" stopColor={c4} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="65" cy="95" r="215" fill="url(#eiuOrb1)" />
        <Circle cx="365" cy="335" r="205" fill="url(#eiuOrb2)" />
        <Circle cx="55" cy="645" r="215" fill="url(#eiuOrb3)" />
        <Circle cx="330" cy="805" r="185" fill="url(#eiuOrb4)" />
      </Svg>
    </View>
  );
}

export type GlassVariant = 'chrome' | 'card' | 'pill' | 'well' | 'modal';

interface GlassSurfaceProps {
  theme: AppTheme;
  variant?: GlassVariant;
  radius?: number;
  gradientColors?: readonly [string, string, ...string[]];
  borderColor?: string;
  highlightColor?: string;
  blurIntensity?: number;
  shadow?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Expressive iOS 26 Liquid Glass surface.
 * - Outer View handles drop shadows without `overflow: 'hidden'` so iOS shadows are never clipped.
 * - Live `<BlurView>` is restricted to static/floating `chrome` and `modal` variants for smooth
 *   60fps scrolling on Android Fabric inside lists; `card`, `pill`, and `well` use translucent
 *   GPU-accelerated gradients with directional specular rims.
 */
export function GlassSurface({
  theme,
  variant = 'card',
  radius = 24,
  gradientColors,
  borderColor,
  highlightColor,
  blurIntensity,
  shadow = variant === 'card' || variant === 'chrome' || variant === 'modal',
  style,
  contentStyle,
  children,
}: GlassSurfaceProps) {
  const usesLiveBlur = variant === 'chrome' || variant === 'modal';

  const resolvedColors: readonly [string, string, ...string[]] =
    gradientColors ??
    (variant === 'chrome'
      ? theme.chromeGradient
      : variant === 'modal'
        ? theme.modalBg
        : variant === 'pill'
          ? theme.pillGradient
          : variant === 'well'
            ? [theme.wellBg, theme.wellBg]
            : theme.cardGradient);

  const resolvedBorder =
    borderColor ??
    (variant === 'chrome'
      ? theme.chromeBorder
      : variant === 'modal'
        ? theme.modalBorder
        : variant === 'pill'
          ? theme.pillBorder
          : variant === 'well'
            ? theme.wellBorder
            : theme.cardBorder);

  const resolvedHighlight =
    highlightColor ??
    (variant === 'chrome'
      ? theme.chromeTopHighlight
      : variant === 'modal'
        ? theme.modalTopHighlight
        : variant === 'card'
          ? theme.cardTopHighlight
          : undefined);

  const intensity =
    blurIntensity ?? (variant === 'modal' ? (theme.isDark ? 48 : 54) : theme.isDark ? 28 : 34);

  const outerShadowStyle: ViewStyle | undefined = shadow
    ? {
        shadowColor: theme.shadowColor,
        shadowOffset: { width: 0, height: variant === 'modal' ? -8 : variant === 'chrome' ? 6 : 10 },
        shadowOpacity: variant === 'modal' ? theme.shadowOpacity * 1.1 : theme.shadowOpacity,
        shadowRadius: variant === 'modal' ? 24 : variant === 'chrome' ? 14 : 18,
        elevation: Platform.OS === 'android' ? (variant === 'modal' ? 10 : variant === 'chrome' ? 3 : 4) : 0,
      }
    : undefined;

  return (
    <View style={[{ borderRadius: radius }, outerShadowStyle, style]}>
      <View
        style={[
        styles.inner,
        Platform.OS === 'web' ? styles.webInnerStack : undefined,
        {
          borderRadius: radius,
          borderColor: resolvedBorder,
        },
        contentStyle,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          Platform.OS === 'web' ? styles.webBackdrop : undefined,
        ]}
      >
        {usesLiveBlur ? (
          <BlurView
            intensity={intensity}
            tint={theme.blurTint}
            experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <LinearGradient
          colors={resolvedColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {resolvedHighlight ? (
          <View
            pointerEvents="none"
            style={[
              styles.specularTop,
              {
                left: Math.min(radius * 0.72, 22),
                right: Math.min(radius * 0.72, 22),
                backgroundColor: resolvedHighlight,
              },
            ]}
          />
        ) : null}
      </View>
      {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  webInnerStack: {
    zIndex: 0,
  },
  webBackdrop: {
    zIndex: -1,
  },
  specularTop: {
    position: 'absolute',
    top: 0,
    height: 1,
    opacity: 0.72,
  },
});
