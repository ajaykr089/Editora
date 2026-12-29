import { DocumentPreview, type DocumentSource } from '@editora/react-native-document-preview';
import { useEditoraProps, useToast } from '@editora/react-native-ui';
import * as Sharing from 'expo-sharing';
import { Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** A file over the whole screen, whatever kind it is. */
export function FilePreview({ source, onClose }: { source: DocumentSource | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { documentPreview } = useEditoraProps();
  const uri = source && typeof source === 'object' && 'uri' in source ? source.uri : null;
  return (
    <Modal visible={!!source} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {source ? (
        <DocumentPreview
          source={source}
          onClose={onClose}
          onShare={uri ? () => Sharing.shareAsync(uri).catch(() => toast.show({ message: 'The file could not be shared', tone: 'danger' })) : undefined}
          insets={insets}
          {...documentPreview}
        />
      ) : null}
    </Modal>
  );
}
