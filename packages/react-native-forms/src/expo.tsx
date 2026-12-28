import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { noAccess, type FormDevice, type FormFiles, type PickedFile, type ScannerProps } from './device';

export { noAccess, type FormDevice, type FormFiles, type PickedFile, type ScannerProps };

// What is used of each module, and no import of them: an app only installs those it needs.
interface Permission { granted: boolean }
interface Photo { uri: string; fileName?: string | null; mimeType?: string; fileSize?: number; width: number; height: number }
interface Photos { canceled: boolean; assets: Photo[] | null }
interface Document { uri: string; name: string; mimeType?: string; size?: number }

export interface ExpoModules {
  /** `import * as ImagePicker from 'expo-image-picker'`: photos from the camera and the gallery. */
  ImagePicker?: {
    requestCameraPermissionsAsync(): Promise<Permission>;
    launchCameraAsync(options?: any): Promise<Photos>;
    launchImageLibraryAsync(options?: any): Promise<Photos>;
    getPendingResultAsync?(): Promise<unknown>;
  };
  /** `import * as DocumentPicker from 'expo-document-picker'`. */
  DocumentPicker?: { getDocumentAsync(options?: any): Promise<{ canceled: boolean; assets: Document[] | null }> };
  /** `import * as Location from 'expo-location'`. */
  Location?: {
    requestForegroundPermissionsAsync(): Promise<Permission>;
    getCurrentPositionAsync(options?: any): Promise<{ coords: { latitude: number; longitude: number; accuracy: number | null }; timestamp: number }>;
  };
  /** `import * as Camera from 'expo-camera'`: reads bar codes and QR codes. */
  Camera?: { CameraView: any; Camera: { requestCameraPermissionsAsync(): Promise<Permission> } };
  /** `import * as FileSystem from 'expo-file-system'`: keeps photos of drafts. */
  FileSystem?: ExpoFileSystem;
}

export interface ExpoFileSystem {
  Paths: { document: any; cache?: any };
  Directory: new (...parts: any[]) => { exists?: boolean; create(options?: any): void; list?(): unknown[] };
  File: new (...parts: any[]) => { uri: string; exists: boolean; delete(): void; copy(to: any): unknown };
}

export interface ExpoDeviceOptions {
  /** Of photos, 0 to 1. Less makes smaller files. Default 0.7. */
  quality?: number;
  /** In the documents of the app, where the photos of drafts are kept. Default `forms`. */
  folder?: string;
  /** Seconds until the search for a location is given up. Default 30. */
  locationTimeout?: number;
}

const photosOf = (result: Photos | null | undefined): PickedFile[] | null =>
  (result && !result.canceled && result.assets?.map(({ uri, fileName, mimeType, fileSize, width, height }) => ({ uri, name: fileName ?? undefined, type: mimeType ?? 'image/jpeg', size: fileSize, width, height }))) || null;

/** Keeps files in a folder in the documents of the app. For an outbox, give it a folder of its own. */
export function expoFiles({ Paths, Directory, File }: ExpoFileSystem, folder: string): FormFiles {
  const at = (name: string) => new File(new Directory(Paths.document, folder), name);
  let made = 0;
  return {
    async keep(uri) {
      new Directory(Paths.document, folder).create({ intermediates: true, idempotent: true });
      const end = /\.[a-z0-9]{1,8}$/i.exec(uri.split(/[?#]/)[0])?.[0] ?? '';
      const name = `${Date.now().toString(36)}-${(made += 1).toString(36)}-${Math.random().toString(36).slice(2, 10)}${end}`;
      await new File(uri).copy(at(name));
      return name;
    },
    uri: (name) => at(name).uri,
    remove(name) {
      const file = at(name);
      if (file.exists) file.delete();
    },
  };
}

/** Cameras are not left open for longer. */
const LONGEST = 60 * 60 * 1000;

/**
 * The picker only remembers a photo if Android closed the screen, not if it ended the whole app. But the camera has written
 * the file by then: it is the first one after the camera was opened, and older than this run of the app.
 */
function lostPhoto({ Paths, Directory }: ExpoFileSystem, since: number, started: number): PickedFile[] | null {
  const folder = Paths.cache && new Directory(Paths.cache, 'ImagePicker');
  if (!folder?.exists || !folder.list) return null;
  const taken = (folder.list() as Array<{ uri: string; size?: number | null; lastModified?: number | null; modificationTime?: number | null }>)
    .map((file) => ({ uri: file.uri, size: file.size ?? 0, time: file.lastModified ?? file.modificationTime ?? 0 }))
    .filter(({ uri, size, time }) => /\.jpe?g$/i.test(uri) && size > 0 && time >= since && time <= Math.min(started, since + LONGEST))
    .sort((a, b) => a.time - b.time)[0];
  return taken ? [{ uri: taken.uri, type: 'image/jpeg', size: taken.size }] : null;
}

/**
 * What a form may use of the phone, from the modules of Expo:
 * `expoDevice({ ImagePicker, FileSystem })`. Create it once, outside of components.
 */
export function expoDevice({ ImagePicker, DocumentPicker, Location, Camera, FileSystem }: ExpoModules, { quality = 0.7, folder = 'forms', locationTimeout = 30 }: ExpoDeviceOptions = {}): FormDevice {
  const started = Date.now();
  const allow = async (ask: Promise<Permission>) => { if (!(await ask).granted) throw noAccess(); };
  return {
    ...(ImagePicker && {
      async takePhoto() {
        await allow(ImagePicker.requestCameraPermissionsAsync());
        return photosOf(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality }));
      },
      // The gallery of the system hands over what was chosen, without access to the rest.
      // `compatible`: a JPEG, as few servers and no older Android phone can show the HEIC of an iPhone.
      choosePhotos: async ({ limit }) => photosOf(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality, allowsMultipleSelection: limit > 1, selectionLimit: limit, orderedSelection: true, preferredAssetRepresentationMode: 'compatible' })),
      async pending(since) {
        const found = await ImagePicker.getPendingResultAsync?.();
        // Older versions give a list.
        const result = (Array.isArray(found) ? found[found.length - 1] : found) as Photos | null | undefined;
        return (result && 'assets' in result ? photosOf(result) : null) ?? (FileSystem ? lostPhoto(FileSystem, since, started) : null);
      },
    } satisfies FormDevice),
    ...(DocumentPicker && {
      async chooseFiles({ limit, types }) {
        const { canceled, assets } = await DocumentPicker.getDocumentAsync({ type: types ?? '*/*', multiple: limit > 1, copyToCacheDirectory: true });
        return canceled || !assets ? null : assets.map(({ uri, name, mimeType, size }) => ({ uri, name, type: mimeType, size }));
      },
    } satisfies FormDevice),
    ...(Location && {
      async locate() {
        await allow(Location.requestForegroundPermissionsAsync());
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const { coords, timestamp } = await Promise.race([
            // 4 is "high": the satellites, and not only the antennas nearby.
            Location.getCurrentPositionAsync({ accuracy: 4 }),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('No location was found in time.')), locationTimeout * 1000); }),
          ]);
          return { latitude: coords.latitude, longitude: coords.longitude, ...(coords.accuracy !== null && { accuracy: Math.round(coords.accuracy) }), at: new Date(timestamp).toISOString() };
        } finally {
          clearTimeout(timer);
        }
      },
    } satisfies FormDevice),
    ...(Camera && { Scanner: scannerOf(Camera) }),
    ...(FileSystem && { files: expoFiles(FileSystem, folder) }),
  };
}

const KINDS = ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'codabar', 'datamatrix', 'pdf417', 'aztec'];

function scannerOf({ CameraView, Camera }: NonNullable<ExpoModules['Camera']>) {
  return function Scanner({ kinds = KINDS, onCode, onError }: ScannerProps) {
    const [ready, setReady] = useState(false);
    useEffect(() => {
      let here = true;
      Camera.requestCameraPermissionsAsync().then(({ granted }) => { if (here) { if (granted) setReady(true); else onError(noAccess()); } }, (error) => { if (here) onError(error); });
      return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return ready ? <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: kinds }} onBarcodeScanned={({ data }: { data: string }) => { if (data) onCode(data); }} onMountError={onError} /> : null;
  };
}
