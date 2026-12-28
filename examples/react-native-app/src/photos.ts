import * as ImagePicker from 'expo-image-picker';

export type PhotoSource = 'camera' | 'gallery';

/** Photos from the camera or the gallery, for `images.pick` of the editor. `null` when nothing was chosen. */
export async function takePhotos(source: PhotoSource, multiple: boolean) {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.6, base64: true };
  if (source === 'gallery') {
    const result = await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: multiple, selectionLimit: multiple ? 6 : 1 });
    return result.assets;
  }
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('The camera is not allowed. You can change that in the settings of the phone.');
  return (await ImagePicker.launchCameraAsync(options)).assets;
}
