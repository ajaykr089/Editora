import type { DocumentSource } from '@editora/react-native-document-preview';
import { FileTextIcon } from '@editora/react-native-icons/icons/file-text';
import { Card, Heading, ListItem, useToast } from '@editora/react-native-ui';
import { useState } from 'react';
import { View } from 'react-native';
import { FILES } from './data/files';
import { FilePreview } from './FilePreview';

/** What the office has added to a job, such as a manual. */
export function FilesCard({ jobId }: { jobId: string }) {
  const [shown, setShown] = useState<DocumentSource | null>(null);
  const toast = useToast();
  const files = FILES[jobId];
  if (!files) return null;
  return (
    <Card>
      <Heading level={3}>Files</Heading>
      <View>
        {files.map((file) => (
          <ListItem
            key={file.name}
            title={file.name}
            description={file.about}
            leading={FileTextIcon}
            onPress={() => file.source().then(setShown, () => toast.show({ message: 'The file could not be opened', tone: 'danger' }))}
          />
        ))}
      </View>
      <FilePreview source={shown} onClose={() => setShown(null)} />
    </Card>
  );
}
