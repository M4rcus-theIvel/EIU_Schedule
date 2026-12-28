import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { AppTheme } from '../theme.ts';
import { GlassSurface } from './LiquidGlass.tsx';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  renderIcon?: (active: boolean, tint: string) => React.ReactNode;
}

interface AnimatedSegmentedBarProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  theme: AppTheme;
  variant?: 'seg' | 'accentSoft';
  radius?: number;
  itemHeight?: number;
  pad?: number;
  textSize?: number;
  style?: StyleProp<ViewStyle>;
}

export function AnimatedSegmentedBar<T extends string>({
  options,
  value,
  onChange,
  theme,
  variant = 'seg',
  radius = 22,
  itemHeight = 36,
  pad = 4,
  textSize = 13,
  style,
}: AnimatedSegmentedBarProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );
  const [trackWidth, setTrackWidth] = useState(0);
  const animIndex = useRef(new Animated.Value(activeIndex)).current;

  useEffect(() => {
    const anim = Animated.spring(animIndex, {
      toValue: activeIndex,
      damping: 24,
      stiffness: 320,
      mass: 0.78,
      useNativeDriver: true,
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [activeIndex, animIndex]);

  const count = options.length;
  const slotWidth = count > 0 && trackWidth > 0 ? trackWidth / count : 0;
  const innerRadius = Math.max(12, radius - pad);

  const translateX =
    count >= 2 && slotWidth > 0
      ? animIndex.interpolate({
          inputRange: options.map((_, i) => i),
          outputRange: options.map((_, i) => i * slotWidth),
        })
      : 0;

  return (
    <GlassSurface
      theme={theme}
      variant="chrome"
      radius={radius}
      style={style}
      contentStyle={{ padding: pad }}
    >
      <View
        style={styles.track}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - trackWidth) > 0.5) {
            setTrackWidth(w);
          }
        }}
      >
        {slotWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pillBase,
              {
                width: slotWidth,
                borderRadius: innerRadius,
                transform: [{ translateX }],
              },
            ]}
          >
            {variant === 'seg' ? (
              <LinearGradient
                colors={theme.activeSegBg}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={[
                  StyleSheet.absoluteFill,
                  styles.pillBorder,
                  {
                    borderRadius: innerRadius,
                    borderColor: theme.activeSegBorder,
                  },
                ]}
              />
            ) : (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.pillBorder,
                  {
                    borderRadius: innerRadius,
                    backgroundColor: theme.accentSoftBg,
                    borderColor: theme.accentSoftBorder,
                  },
                ]}
              />
            )}
          </Animated.View>
        ) : null}

        {options.map((opt) => {
          const active = opt.id === value;
          const tint = active
            ? variant === 'seg'
              ? theme.textPrimary
              : theme.accent
            : variant === 'seg'
              ? theme.textSecondary
              : theme.textMuted;
          const textColor = active
            ? variant === 'seg'
              ? theme.textPrimary
              : theme.accentText
            : theme.textSecondary;

          return (
            <Pressable
              key={opt.id}
              onPress={() => onChange(opt.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={opt.label}
              style={[
                styles.itemBtn,
                { height: itemHeight, borderRadius: innerRadius },
                slotWidth === 0 && active
                  ? {
                      backgroundColor:
                        variant === 'seg' ? theme.activeSegBg[0] : theme.accentSoftBg,
                      borderColor:
                        variant === 'seg' ? theme.activeSegBorder : theme.accentSoftBorder,
                      borderWidth: 1,
                    }
                  : null,
              ]}
            >
              {opt.renderIcon ? opt.renderIcon(active, tint) : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  {
                    fontSize: textSize,
                    fontWeight: variant === 'accentSoft' || active ? '700' : '600',
                    color: textColor,
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    position: 'relative',
    width: '100%',
  },
  pillBase: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  pillBorder: {
    borderWidth: 1,
  },
  itemBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 6,
  },
  label: {
    letterSpacing: -0.1,
  },
});
