import { useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform } from 'react-native';
import { AIReviewPanel, type AIReviewPanelProps } from './AIReviewPanel';

export interface AIReviewModalProps extends AIReviewPanelProps {
  visible: boolean;
}

/** `AIReviewPanel` over the whole screen. */
export function AIReviewModal({ visible, ...props }: AIReviewModalProps) {
  const leave = useRef<(() => void) | null>(null);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => leave.current?.()}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <AIReviewPanel {...props} leaveRef={leave} />
      </KeyboardAvoidingView>
    </Modal>
  );
}
