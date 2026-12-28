import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

/** The camera or the gallery, for `images.pick` of the editor. */
export async function pickPhotos({ multiple }: { multiple: boolean }) {
  const source = await new Promise<'camera' | 'gallery' | null>((resolve) =>
    Alert.alert('Add a photo', undefined, [
      { text: 'Take a photo', onPress: () => resolve('camera') },
      { text: 'Choose from the gallery', onPress: () => resolve('gallery') },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) }),
  );
  if (!source) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.6, base64: true };
  if (source === 'gallery') {
    const result = await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: multiple, selectionLimit: multiple ? 6 : 1 });
    return result.assets;
  }
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('The camera is not allowed. You can change that in the settings of the phone.');
  return (await ImagePicker.launchCameraAsync(options)).assets;
}
