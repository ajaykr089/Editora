import * as ImagePicker from 'expo-image-picker';

export type PhotoSource = 'camera' | 'gallery';

/** `null` when nothing was chosen. With `embedded` the bytes come along, for `images.pick` of the editor, which keeps them in the text. */
export async function takePhotos(source: PhotoSource, { multiple = false, embedded = false } = {}) {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.6, base64: embedded };
  if (source === 'gallery') {
    const result = await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: multiple, selectionLimit: multiple ? 6 : 1 });
    return result.assets;
  }
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('The camera is not allowed. You can change that in the settings of the phone.');
  return (await ImagePicker.launchCameraAsync(options)).assets;
}
