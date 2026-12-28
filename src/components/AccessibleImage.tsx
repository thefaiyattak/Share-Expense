import React from 'react';
import { Image, ImageProps } from 'react-native';

type NonEmptyString<T extends string = string> = T extends '' ? never : T;

type BaseAccessibleImageProps = Omit<
  ImageProps,
  | 'accessible'
  | 'accessibilityLabel'
  | 'accessibilityRole'
  | 'accessibilityElementsHidden'
  | 'importantForAccessibility'
  | 'alt'
>;

export type InformativeAccessibleImageProps<T extends string = string> =
  BaseAccessibleImageProps & {
    alt: NonEmptyString<T>;
    decorative?: false;
  };

export type DecorativeAccessibleImageProps = BaseAccessibleImageProps & {
  decorative: true;
  alt?: never;
};

export type AccessibleImageProps<T extends string = string> =
  | InformativeAccessibleImageProps<T>
  | DecorativeAccessibleImageProps;

/**
 * Accessible image primitive enforcing WCAG 2.2 SC 1.1.1 (Non-text Content).
 * Callers must either provide a non-empty `alt` text description or explicitly
 * mark the image as `decorative={true}` so assistive technologies hide it.
 */
export function AccessibleImage<T extends string = string>(
  props: AccessibleImageProps<T>
) {
  if (props.decorative) {
    const { decorative: _decorative, alt: _alt, ...imageProps } = props;
    return (
      <Image
        {...imageProps}
        accessible={false}
        importantForAccessibility="no"
        accessibilityElementsHidden={true}
      />
    );
  }

  const { alt, decorative: _decorative, ...imageProps } = props;
  return (
    <Image
      {...imageProps}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={alt}
    />
  );
}

export default AccessibleImage;
