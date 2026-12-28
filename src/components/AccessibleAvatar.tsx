import React from 'react';
import {
  ImageProps,
  ImageSourcePropType,
  ImageStyle,
  StyleProp,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { AccessibleImage } from './AccessibleImage';

type BaseAccessibleAvatarProps = {
  source?: ImageSourcePropType;
  uri?: string | null;
  imageStyle?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  fallback?: React.ReactNode;
  badge?: React.ReactNode;
  resizeMode?: ImageProps['resizeMode'];
};

export type InteractiveAccessibleAvatarProps = BaseAccessibleAvatarProps & {
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  activeOpacity?: number;
  decorative?: never;
};

export type DecorativeAccessibleAvatarProps = BaseAccessibleAvatarProps & {
  onPress?: undefined;
  decorative?: true;
  accessibilityLabel?: never;
  accessibilityHint?: never;
  activeOpacity?: never;
};

export type InformativeAccessibleAvatarProps = BaseAccessibleAvatarProps & {
  onPress?: undefined;
  decorative: false;
  accessibilityLabel: string;
  accessibilityHint?: never;
  activeOpacity?: never;
};

export type AccessibleAvatarProps =
  | InteractiveAccessibleAvatarProps
  | DecorativeAccessibleAvatarProps
  | InformativeAccessibleAvatarProps;

/**
 * Accessible avatar primitive supporting:
 * 1. Decorative mode (default): hides the avatar from screen readers when rendered
 *    beside a visible user or group name to avoid redundant announcements.
 * 2. Informative mode (`decorative={false}` + `accessibilityLabel`): exposes the
 *    avatar as an accessible image with a descriptive label.
 * 3. Interactive button mode (`onPress` + `accessibilityLabel`): renders an
 *    accessible button (`accessibilityRole="button"`) for avatar pickers.
 */
export function AccessibleAvatar(props: AccessibleAvatarProps) {
  const {
    source,
    uri,
    imageStyle,
    containerStyle,
    fallback,
    badge,
    resizeMode,
  } = props;

  const resolvedSource: ImageSourcePropType | undefined =
    source ?? (uri ? { uri } : undefined);

  if (props.onPress) {
    return (
      <TouchableOpacity
        onPress={props.onPress}
        style={containerStyle}
        activeOpacity={props.activeOpacity}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={props.accessibilityLabel}
        accessibilityHint={props.accessibilityHint}
      >
        {resolvedSource ? (
          <AccessibleImage
            source={resolvedSource}
            style={imageStyle}
            resizeMode={resizeMode}
            decorative={true}
          />
        ) : (
          fallback
        )}
        {badge}
      </TouchableOpacity>
    );
  }

  const isDecorative = props.decorative !== false;

  if (!containerStyle && !fallback && !badge && resolvedSource) {
    if (isDecorative) {
      return (
        <AccessibleImage
          source={resolvedSource}
          style={imageStyle}
          resizeMode={resizeMode}
          decorative={true}
        />
      );
    }

    return (
      <AccessibleImage
        source={resolvedSource}
        style={imageStyle}
        resizeMode={resizeMode}
        alt={props.accessibilityLabel}
      />
    );
  }

  if (isDecorative) {
    return (
      <View
        style={containerStyle}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden={true}
      >
        {resolvedSource ? (
          <AccessibleImage
            source={resolvedSource}
            style={imageStyle}
            resizeMode={resizeMode}
            decorative={true}
          />
        ) : (
          fallback
        )}
        {badge}
      </View>
    );
  }

  return (
    <View
      style={containerStyle}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={props.accessibilityLabel}
    >
      {resolvedSource ? (
        <AccessibleImage
          source={resolvedSource}
          style={imageStyle}
          resizeMode={resizeMode}
          decorative={true}
        />
      ) : (
        fallback
      )}
      {badge}
    </View>
  );
}

export default AccessibleAvatar;
