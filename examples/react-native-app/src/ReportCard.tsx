import { useDrafts } from '@editora/react-native-drafts';
import { Badge, Button, Card, Heading, Text } from '@editora/react-native-ui';
import { toPlainText } from '@editora/react-native-viewer';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { clock } from './clock';
import { outbox, useDelivery } from './data/outbox';
import { drafts, useReport } from './data/reports';

/** How far the report of a job is, and what to do next. */
export function ReportCard({ jobId }: { jobId: string }) {
  const router = useRouter();
  const report = useReport(jobId);
  const delivery = useDelivery(jobId);
  const draft = useDrafts(drafts)?.some(({ key }) => key === jobId);
  const start = useMemo(() => toPlainText(report.html, { maxLength: 200 }), [report.html]);
  const go = (screen: 'report' | 'sign') => router.push({ pathname: `/job/[id]/${screen}`, params: { id: jobId } });
  const closed = !!report.sentAt || !!delivery;
  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Heading level={3} style={{ flexGrow: 1 }}>Report</Heading>
        {report.sentAt ? <Badge tone="success">{`Sent, ${clock(report.sentAt)}`}</Badge> : delivery ? <Badge tone={delivery.tone}>{delivery.text}</Badge> : null}
        {draft && !closed ? <Badge tone="warning">Not saved yet</Badge> : null}
        {report.signature && !closed ? <Badge tone="success">Signed</Badge> : null}
      </View>
      {report.html ? <Text numberOfLines={3} tone="muted">{start || 'Photos'}</Text> : null}
      {delivery?.failed ? <Button variant="soft" onPress={() => outbox.retry()}>Try again</Button> : null}
      {report.html ? <Button variant={closed ? 'soft' : 'solid'} onPress={() => go('sign')}>{closed ? 'Read' : 'Read and sign'}</Button> : null}
      {closed ? null : <Button variant={report.html ? 'soft' : 'solid'} onPress={() => go('report')}>{report.html || draft ? 'Go on writing' : 'Write the report'}</Button>}
    </Card>
  );
}
