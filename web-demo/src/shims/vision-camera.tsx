import React, { forwardRef, useImperativeHandle, useRef } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";

export const CommonResolutions = {
  FHD_16_9: { width: 1080, height: 1920 },
  HD_16_9: { width: 720, height: 1280 },
} as const;

export interface CameraRef {
  readonly focus: () => Promise<void>;
}

export interface ScannedObject {
  readonly type: string;
  readonly value: string;
}

export type ScannedObjectType = "qr-code" | "ean-13";

export interface Recorder {
  readonly startRecording: (
    onRecordingFinished: (video: { readonly path: string; readonly duration: number; readonly size: number }) => void,
    onRecordingError: (error: Error) => void,
  ) => void;
  readonly stopRecording: () => Promise<void>;
}

export function isScannedCode(obj: ScannedObject): boolean {
  return typeof obj?.value === "string" && obj.value.length > 0;
}

export function useCameraDevice(_position: "back" | "front" = "back"): { readonly id: string; readonly position: string } {
  return { id: "web-sim-back-cam", position: "back" };
}

export function useCameraPermission(): {
  readonly hasPermission: boolean;
  readonly requestPermission: () => Promise<boolean>;
} {
  return {
    hasPermission: true,
    requestPermission: async () => true,
  };
}

export function usePreviewOutput(): { readonly kind: "preview" } {
  return { kind: "preview" };
}

export function useVideoOutput(_opts?: unknown): {
  readonly kind: "video";
  readonly createRecorder: (opts?: unknown) => Recorder;
} {
  return {
    kind: "video",
    createRecorder: () => {
      let finishedCb: ((video: { readonly path: string; readonly duration: number; readonly size: number }) => void) | null =
        null;
      return {
        startRecording(onFinished) {
          finishedCb = onFinished;
        },
        async stopRecording() {
          finishedCb?.({
            path: "https://cdn.stagebuddy.ro/demo/captured-festival-clip.mp4",
            duration: 6,
            size: 6_400_000,
          });
        },
      };
    },
  };
}

export function useObjectOutput(opts?: {
  readonly types?: readonly ScannedObjectType[];
  readonly onObjectsScanned?: (objects: readonly ScannedObject[]) => void;
}): {
  readonly kind: "object";
  readonly onObjectsScanned?: (objects: readonly ScannedObject[]) => void;
} {
  return {
    kind: "object",
    onObjectsScanned: opts?.onObjectsScanned,
  };
}

export interface CameraProps {
  readonly style?: StyleProp<ViewStyle>;
  readonly device?: unknown;
  readonly outputs?: readonly unknown[];
  readonly isActive?: boolean;
  readonly torchMode?: "on" | "off";
}

export const Camera = forwardRef<CameraRef, CameraProps>(function Camera(
  { style, isActive, outputs },
  ref,
) {
  useImperativeHandle(ref, () => ({
    async focus() {},
  }));

  const objectOutput = (outputs ?? []).find(
    (o): o is { readonly kind: "object"; readonly onObjectsScanned?: (objects: readonly ScannedObject[]) => void } =>
      Boolean(o && typeof o === "object" && (o as { kind?: string }).kind === "object"),
  );
  const simCountRef = useRef(0);

  return (
    <View
      style={[
        style,
        {
          backgroundColor: "#141824",
          backgroundImage:
            "radial-gradient(circle at 50% 42%, rgba(148,40,170,0.34), rgba(9,11,14,0.92) 70%)",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
        } as unknown as ViewStyle,
      ]}
    >
      <View
        style={{
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.24)",
          borderStyle: "dashed",
          borderRadius: 16,
          paddingHorizontal: 18,
          paddingVertical: 14,
          alignItems: "center",
          gap: 8,
        }}
      >
        <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>
          {isActive ? "VIEWFINDER SIMULATOR (WEB)" : "CAMERA STANDBY"}
        </Text>
        <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, textAlign: "center" }}>
          Hardware VisionCamera preview is emulated in browser mode. Use Manual #408 above for valid KDS redemption.
        </Text>
        {objectOutput?.onObjectsScanned ? (
          <Pressable
            onPress={() => {
              simCountRef.current += 1;
              objectOutput.onObjectsScanned?.([
                { type: "qr-code", value: `SB1:DEMO-NONCE-${simCountRef.current}` },
              ]);
            }}
            style={{
              marginTop: 6,
              backgroundColor: "#9428AA",
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 999,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>
              Simulate QR Scan
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});
