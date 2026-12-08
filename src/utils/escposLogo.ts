// escposLogo.ts  (reviewed + fixed)
import { AlphaType, ColorType, Skia } from "@shopify/react-native-skia";
import { Buffer } from "buffer";

const ESC = 0x1b;
const GS = 0x1d;

type LogoOptions = {
  paperMm?: number;
  maxWidthDots?: number;
  maxHeightDots?: number;
  threshold?: number;
};

const dotsForPaper = (paperMm: number): number =>
  Number(paperMm) >= 70 ? 576 : 384;

async function loadBytes(url: string): Promise<Uint8Array> {
  // data: URIs are decoded directly (fetch() on them is unreliable on Android)
  if (url.startsWith("data:")) {
    const base64 = url.slice(url.indexOf(",") + 1);
    return Uint8Array.from(Buffer.from(base64, "base64"));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error("Logo could not be downloaded.");
  return new Uint8Array(await response.arrayBuffer());
}

export async function logoToEscPosBytes(
  logoUrl: string | null | undefined,
  {
    paperMm = 58,
    maxWidthDots = 240,
    maxHeightDots = 120,
    threshold = 160,
  }: LogoOptions = {},
): Promise<Uint8Array | null> {
  if (!logoUrl) return null;

  try {
    const data = await loadBytes(logoUrl);

    const skData = Skia.Data.fromBytes(data);
    const image = Skia.Image.MakeImageFromEncoded(skData);
    if (!image) throw new Error("Unsupported logo image format.");

    const sourceWidth = image.width();
    const sourceHeight = image.height();
    if (!sourceWidth || !sourceHeight) return null;

    const width = dotsForPaper(paperMm);
    const logoWidth = Math.min(maxWidthDots, width - 16);
    const scale = Math.min(
      logoWidth / sourceWidth,
      maxHeightDots / sourceHeight,
      1,
    );

    const drawWidth = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const surface = Skia.Surface.Make(width, height);
    if (!surface) throw new Error("Could not create logo bitmap.");

    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color("#ffffff"));

    const left = Math.floor((width - drawWidth) / 2);
    const destination = Skia.XYWHRect(left, 0, drawWidth, height);
    const source = Skia.XYWHRect(0, 0, sourceWidth, sourceHeight);

    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    canvas.drawImageRect(image, source, destination, paint);
    surface.flush();

    const snapshot = surface.makeImageSnapshot();
    const rgba = snapshot.readPixels(0, 0, {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    if (!rgba) throw new Error("Could not read logo pixels.");

    const bytesPerRow = Math.ceil(width / 8);
    const raster = new Uint8Array(bytesPerRow * height);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const luminance =
          0.299 * (rgba[i] as number) +
          0.587 * (rgba[i + 1] as number) +
          0.114 * (rgba[i + 2] as number);
        if (luminance < threshold) {
          raster[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    // ESC a 0 (left) + GS v 0 (raster bit image)
    const header = [
      ESC,
      0x61,
      0x00,
      GS,
      0x76,
      0x30,
      0x00,
      bytesPerRow & 0xff,
      (bytesPerRow >> 8) & 0xff,
      height & 0xff,
      (height >> 8) & 0xff,
    ];
    const footer = [0x0a, ESC, 0x61, 0x00];

    const result = new Uint8Array(
      header.length + raster.length + footer.length,
    );
    result.set(header, 0);
    result.set(raster, header.length);
    result.set(footer, header.length + raster.length);
    return result;
  } catch (error) {
    console.warn("Logo print skipped:", error);
    return null;
  }
}

// // src/utils/escposLogo.ts

// import { Skia } from "@shopify/react-native-skia";

// const ESC = 0x1b;
// const GS = 0x1d;

// type LogoOptions = {
//   paperMm?: number;
//   maxWidthDots?: number;
//   maxHeightDots?: number;
//   threshold?: number;
// };

// const dotsForPaper = (paperMm: number): number =>
//   Number(paperMm) >= 70 ? 576 : 384;

// export async function logoToEscPosBytes(
//   logoUrl: string | null | undefined,
//   {
//     paperMm = 58,
//     maxWidthDots = 240,
//     maxHeightDots = 120,
//     threshold = 160,
//   }: LogoOptions = {},
// ): Promise<Uint8Array | null> {
//   if (!logoUrl) return null;

//   try {
//     const response = await fetch(logoUrl);

//     if (!response.ok) {
//       throw new Error("Logo could not be downloaded.");
//     }

//     const imageBuffer = await response.arrayBuffer();
//     const data = new Uint8Array(imageBuffer);

//     const skData = Skia.Data.fromBytes(data);
//     const image = Skia.Image.MakeImageFromEncoded(skData);

//     if (!image) {
//       throw new Error("Unsupported logo image format.");
//     }

//     const sourceWidth = image.width();
//     const sourceHeight = image.height();

//     if (!sourceWidth || !sourceHeight) return null;

//     const paperDots = dotsForPaper(paperMm);
//     const width = paperDots;
//     const logoWidth = Math.min(maxWidthDots, paperDots - 16);

//     const scale = Math.min(
//       logoWidth / sourceWidth,
//       maxHeightDots / sourceHeight,
//       1,
//     );

//     const drawWidth = Math.max(1, Math.round(sourceWidth * scale));

//     const height = Math.max(1, Math.round(sourceHeight * scale));

//     const surface = Skia.Surface.Make(width, height);

//     if (!surface) {
//       throw new Error("Could not create logo bitmap.");
//     }

//     const canvas = surface.getCanvas();

//     canvas.clear(Skia.Color("#ffffff"));

//     const left = Math.floor((width - drawWidth) / 2);

//     const destination = Skia.XYWHRect(left, 0, drawWidth, height);

//     const source = Skia.XYWHRect(0, 0, sourceWidth, sourceHeight);

//     const paint = Skia.Paint();
//     paint.setAntiAlias(true);

//     canvas.drawImageRect(image, source, destination, paint);

//     surface.flush();

//     const snapshot = surface.makeImageSnapshot();

//     const rgba = snapshot.readPixels(0, 0, {
//       width,
//       height,
//       colorType: 4,
//       alphaType: 2,
//     });

//     if (!rgba) {
//       throw new Error("Could not read logo pixels.");
//     }

//     const bytesPerRow = Math.ceil(width / 8);
//     const raster = new Uint8Array(bytesPerRow * height);

//     for (let y = 0; y < height; y++) {
//       for (let x = 0; x < width; x++) {
//         const index = (y * width + x) * 4;

//         const red = rgba[index];
//         const green = rgba[index + 1];
//         const blue = rgba[index + 2];

//         const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;

//         if (luminance < threshold) {
//           raster[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
//         }
//       }
//     }

//     const header = [
//       ESC,
//       0x61,
//       0x00,
//       GS,
//       0x76,
//       0x30,
//       0x00,
//       bytesPerRow & 0xff,
//       (bytesPerRow >> 8) & 0xff,
//       height & 0xff,
//       (height >> 8) & 0xff,
//     ];

//     const footer = [0x0a, ESC, 0x61, 0x00];

//     const result = new Uint8Array(
//       header.length + raster.length + footer.length,
//     );

//     result.set(header, 0);
//     result.set(raster, header.length);
//     result.set(footer, header.length + raster.length);

//     return result;
//   } catch (error) {
//     console.error("Logo print skipped:", error);
//     return null;
//   }
// }
