import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Pressable, StatusBar, View } from 'react-native';
import { atStart } from './card';
import { useIsLow } from './low';
import { Text } from './text';
import type { WorkflowTheme } from './theme';

export interface Insets {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

/** A button with a word on it: it needs no icons, and grows with the text size. */
export function Button({ title, onPress, theme, isMain = false, isBad = false, isOff = false, isOn, testID }: { title: string; onPress: () => void; theme: WorkflowTheme; isMain?: boolean; isBad?: boolean; isOff?: boolean; isOn?: boolean; testID?: string }) {
  const isFilled = isMain || isOn;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: isOff, ...(isOn === undefined ? {} : { selected: isOn }) }}
      disabled={isOff}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: isFilled ? theme.accent : theme.border, backgroundColor: isFilled ? theme.accent : theme.card, opacity: isOff ? 0.45 : pressed ? 0.7 : 1 })}
    >
      <Text maxFontSizeMultiplier={1.8} style={{ fontSize: 15, fontWeight: '600', color: isFilled ? theme.onAccent : isBad ? theme.danger : theme.text }}>
        {title}
      </Text>
    </Pressable>
  );
}

/** Something that comes up from the bottom, over all of the app. */
export function Sheet({ title, close, onClose, onDone = onClose, theme, insets = {}, children }: { title: string; close: string; onClose: () => void; /** The button, when it does something else. */ onDone?: () => void; theme: WorkflowTheme; insets?: Insets; children: ReactNode }) {
  const [isStill, setStill] = useState(false);
  const isLow = useIsLow();
  useEffect(() => {
    let isHere = true;
    AccessibilityInfo.isReduceMotionEnabled().then((is) => isHere && setStill(is), () => {});
    return () => void (isHere = false);
  }, []);
  return (
    <Modal transparent visible animationType={isStill ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessible={false} importantForAccessibility="no" onPress={onDone} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#00000066' }} testID="workflow-backdrop" />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          // With little room, all of it is used: the title goes, and the button is at the side.
          style={{ maxHeight: isLow ? '100%' : '80%', marginTop: isLow ? Math.max(insets.top ?? 0, StatusBar.currentHeight ?? 0) : 0, flexDirection: isLow ? 'row-reverse' : 'column', flexShrink: 1, width: '100%', maxWidth: 640, alignSelf: 'center', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, paddingBottom: isLow ? 0 : insets.bottom ?? 0, paddingLeft: insets.left ?? 0, paddingRight: insets.right ?? 0, backgroundColor: theme.card }}
        >
          <View style={{ flexDirection: 'row', alignItems: isLow ? 'flex-start' : 'center', gap: 12, paddingEnd: 16, paddingStart: isLow ? 0 : 16, paddingVertical: isLow ? 4 : 8 }}>
            {isLow ? null : (
              <Text accessibilityRole="header" style={{ ...atStart(), flex: 1, fontSize: 18, fontWeight: '700', color: theme.text }}>
                {title}
              </Text>
            )}
            <Button title={close} onPress={onDone} theme={theme} />
          </View>
          <View style={{ flexShrink: 1, flexGrow: isLow ? 1 : 0, flexBasis: isLow ? 0 : 'auto' }}>{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
