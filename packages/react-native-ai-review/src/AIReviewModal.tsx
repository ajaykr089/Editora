import { useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform } from 'react-native';
import { AIReviewPanel, type AIReviewPanelProps } from './AIReviewPanel';

export interface AIReviewModalProps extends AIReviewPanelProps {
  visible: boolean;
}

/** `AIReviewPanel` over the whole screen. */
export function AIReviewModal({ visible, ...props }: AIReviewModalProps) {
  const leave = useRef<(() => void) | null>(null);
  // Android keeps a modal clear of the phone's bars by itself. With `insets` the panel does that, so the modal may fill
  // the screen: otherwise the room is there twice. Android no longer makes space for the keyboard then.
  const fills = !!props.insets;
  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={fills} navigationBarTranslucent={fills} onRequestClose={() => leave.current?.()}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' || fills ? 'padding' : undefined}>
        <AIReviewPanel {...props} leaveRef={leave} />
      </KeyboardAvoidingView>
    </Modal>
  );
}
