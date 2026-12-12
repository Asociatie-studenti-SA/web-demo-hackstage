import React from "react";
import { StyleSheet } from "react-native";

type SvgCommonProps = Record<string, unknown> & {
  readonly children?: React.ReactNode;
  readonly style?: unknown;
};

function normalizeStyle(style: unknown): React.CSSProperties | undefined {
  if (!style) return undefined;
  const flat = StyleSheet.flatten(style as never) as React.CSSProperties | undefined;
  return flat;
}

export function Svg({ children, style, width, height, viewBox, ...rest }: SvgCommonProps): React.ReactElement {
  return (
    <svg
      width={width as string | number | undefined}
      height={height as string | number | undefined}
      viewBox={viewBox as string | undefined}
      style={normalizeStyle(style)}
      {...(rest as React.SVGProps<SVGSVGElement>)}
    >
      {children}
    </svg>
  );
}

export function Path(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <path style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGPathElement>)} />;
}

export function Circle(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <circle style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGCircleElement>)} />;
}

export function Rect(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <rect style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGRectElement>)} />;
}

export function Line(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <line style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGLineElement>)} />;
}

export function Polyline(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <polyline style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGPolylineElement>)} />;
}

export function Polygon(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <polygon style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGPolygonElement>)} />;
}

export function Ellipse(props: SvgCommonProps): React.ReactElement {
  const { style, ...rest } = props;
  return <ellipse style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGEllipseElement>)} />;
}

export function G({ children, style, ...rest }: SvgCommonProps): React.ReactElement {
  return (
    <g style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGGElement>)}>
      {children}
    </g>
  );
}

export function Defs({ children }: SvgCommonProps): React.ReactElement {
  return <defs>{children}</defs>;
}

export function Mask({ children, style, ...rest }: SvgCommonProps): React.ReactElement {
  return (
    <mask style={normalizeStyle(style)} {...(rest as React.SVGProps<SVGMaskElement>)}>
      {children}
    </mask>
  );
}

export function RadialGradient({ children, ...rest }: SvgCommonProps): React.ReactElement {
  return (
    <radialGradient {...(rest as React.SVGProps<SVGRadialGradientElement>)}>
      {children}
    </radialGradient>
  );
}

export function Stop(props: SvgCommonProps): React.ReactElement {
  return <stop {...(props as React.SVGProps<SVGStopElement>)} />;
}

export function Pattern({ children, ...rest }: SvgCommonProps): React.ReactElement {
  return <pattern {...(rest as React.SVGProps<SVGPatternElement>)}>{children}</pattern>;
}

export default Svg;
