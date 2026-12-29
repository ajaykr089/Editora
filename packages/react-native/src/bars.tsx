import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AccessibilityInfo, BackHandler, I18nManager, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EditoraComments, type CommentLabels } from './commentPanel';
import type { EditorController } from './controller';
import type { ICONS } from './icons.generated';
import type { MentionItem } from './mentions';
import type { CropShape, CropState, EditorState, ImageSize, ImageState, MediaState, PlainCommand, TableState, TextAlign, TrackedChange } from './protocol';
import type { RecordingState } from './recording';
import { Avatar, Bar, Button, Field, useColors, type BarColors, type BarProps } from './ui';
import { useEditorState } from './useEditora';

export type { BarColors } from './ui';

export type ToolbarItem =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'checklist'
  | 'textColor'
  | 'highlight'
  | 'align'
  | 'indent'
  | 'outdent'
  | 'blockquote'
  | 'link'
  | 'comment'
  | 'mention'
  | 'image'
  | 'video'
  | 'audio'
  | 'file'
  | 'table'
  | 'clearFormatting'
  | 'undo'
  | 'redo'
  | 'trackChanges'
  | 'hideKeyboard';

/** A button of your own among the others. */
export interface CustomToolbarItem {
  key: string;
  /** What a screen reader says, and what is shown when there is no `icon`. */
  label: string;
  icon?: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

interface ItemSpec {
  icon?: keyof typeof ICONS;
  command?: PlainCommand;
  active?: (state: EditorState) => boolean;
  /** Out of place where the caret is. */
  disabled?: (state: EditorState) => boolean;
}

const outsideLists = (s: EditorState) => !s.bulletList && !s.orderedList;
const ITEMS: Record<ToolbarItem, ItemSpec> = {
  bold: { icon: 'bold', command: 'bold', active: (s) => s.bold },
  italic: { icon: 'italic', command: 'italic', active: (s) => s.italic },
  underline: { icon: 'underline', command: 'underline', active: (s) => s.underline },
  strikethrough: { icon: 'strikethrough', command: 'strikethrough', active: (s) => s.strikethrough },
  heading1: { icon: 'heading1', command: 'heading1', active: (s) => s.block === 'heading1' },
  heading2: { icon: 'heading2', command: 'heading2', active: (s) => s.block === 'heading2' },
  heading3: { icon: 'heading3', command: 'heading3', active: (s) => s.block === 'heading3' },
  bulletList: { icon: 'bulletList', command: 'bulletList', active: (s) => s.bulletList },
  orderedList: { icon: 'orderedList', command: 'orderedList', active: (s) => s.orderedList },
  checklist: { icon: 'checklist', command: 'checklist', active: (s) => s.checklist },
  textColor: { icon: 'textColor', active: (s) => s.color !== null },
  highlight: { icon: 'highlight', active: (s) => s.highlight !== null },
  align: { icon: 'alignLeft' },
  indent: { icon: 'indent', command: 'indent', disabled: outsideLists },
  outdent: { icon: 'outdent', command: 'outdent', disabled: outsideLists },
  blockquote: { icon: 'blockquote', command: 'blockquote', active: (s) => s.blockquote },
  link: { icon: 'link', active: (s) => s.link !== null },
  mention: { icon: 'mention', active: (s) => s.mention !== null },
  image: { icon: 'image' },
  video: { icon: 'video' },
  audio: { icon: 'audio' },
  file: { icon: 'file' },
  table: { icon: 'table', active: (s) => s.table !== null },
  clearFormatting: { command: 'clearFormatting' },
  undo: { icon: 'undo', command: 'undo' },
  redo: { icon: 'redo', command: 'redo' },
  trackChanges: { icon: 'trackChanges', command: 'toggleTrackChanges', active: (s) => s.trackChanges },
  comment: { icon: 'comment', active: (s) => s.comment !== null },
  hideKeyboard: { icon: 'hideKeyboard' },
};

/** `image` shows when `useEditora` has `images`, or the toolbar an `onImagePress`, `video` when it has `videos`, `audio` when it has `audio`, `file` when it has `files`, `mention` when it has `mentions`, `comment` when it has `comments`, `hideKeyboard` while the keyboard is open. */
export const DEFAULT_TOOLBAR: ToolbarItem[] = [
  'undo', 'redo', 'comment', 'bold', 'italic', 'underline', 'strikethrough', 'heading1', 'heading2', 'textColor', 'highlight',
  'bulletList', 'orderedList', 'checklist', 'align',
  'indent', 'outdent', 'blockquote', 'link', 'mention', 'image', 'video', 'audio', 'file', 'table', 'clearFormatting', 'hideKeyboard',
];

export interface ToolbarLabels extends Record<ToolbarItem, string> {
  linkAddress: string;
  linkPlaceholder: string;
  applyLink: string;
  cancel: string;
}

const TOOLBAR_LABELS: ToolbarLabels = {
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  bulletList: 'Bulleted list',
  orderedList: 'Numbered list',
  checklist: 'Checklist',
  textColor: 'Text color',
  highlight: 'Highlight',
  align: 'Alignment',
  indent: 'Indent',
  outdent: 'Outdent',
  blockquote: 'Quote',
  link: 'Link',
  comment: 'Comment',
  mention: 'Mention',
  image: 'Picture',
  video: 'Video',
  audio: 'Recording',
  file: 'File',
  table: 'Table',
  clearFormatting: 'Clear formatting',
  undo: 'Undo',
  redo: 'Redo',
  trackChanges: 'Track changes',
  hideKeyboard: 'Hide keyboard',
  linkAddress: 'Link address',
  linkPlaceholder: 'https://example.com',
  applyLink: 'Done',
  cancel: 'Cancel',
};

export interface ImageLabels {
  replace: string;
  small: string;
  medium: string;
  large: string;
  full: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  describe: string;
  describePlaceholder: string;
  caption: string;
  captionPlaceholder: string;
  moveUp: string;
  moveDown: string;
  remove: string;
  done: string;
  uploading: (percent: number) => string;
  failed: string;
  retry: string;
  /** Opens cropping and turning. */
  crop: string;
  /** Back to the picture before it was cropped. */
  restore: string;
  /** Leaves the picture as it is, while another is being stored in its place. */
  keepOld: string;
}

const IMAGE_LABELS: ImageLabels = {
  replace: 'Replace',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  full: 'Full width',
  alignLeft: 'Align left',
  alignCenter: 'Center',
  alignRight: 'Align right',
  describe: 'Description',
  describePlaceholder: 'What the picture shows',
  caption: 'Caption',
  captionPlaceholder: 'Shown under the picture',
  moveUp: 'Move up',
  moveDown: 'Move down',
  remove: 'Delete picture',
  done: 'Done',
  uploading: (percent) => `Uploading ${percent}%`,
  failed: 'Not uploaded',
  retry: 'Try again',
  crop: 'Crop and rotate',
  restore: 'Original picture',
  keepOld: 'Keep the old picture',
};

export interface CropLabels {
  cancelCrop: string;
  applyCrop: string;
  rotateLeft: string;
  rotateRight: string;
  flip: string;
  flipVertical: string;
  /** Any shape. */
  shapeFree: string;
  /** The shape the picture has. */
  shapeOriginal: string;
  shapeSquare: string;
  /** For a screen reader, of a shape such as 4:3. */
  shape: (ratio: string) => string;
  /** For a screen reader, after each change. */
  cropSize: (width: number, height: number) => string;
  openingPicture: string;
  savingPicture: string;
  pictureNotOpened: string;
}

const CROP_LABELS: CropLabels = {
  cancelCrop: 'Cancel cropping',
  applyCrop: 'Done',
  rotateLeft: 'Rotate left',
  rotateRight: 'Rotate right',
  flip: 'Flip',
  flipVertical: 'Flip upside down',
  shapeFree: 'Free',
  shapeOriginal: 'Original',
  shapeSquare: 'Square',
  shape: (ratio) => `Shape ${ratio}`,
  cropSize: (width, height) => `${width} by ${height} pixels`,
  openingPicture: 'Opening the picture…',
  savingPicture: 'Saving…',
  pictureNotOpened: 'The picture could not be opened.',
};

const SHAPES: CropShape[] = ['free', 'original', '1:1', '4:3', '3:4', '16:9', '9:16'];

/** Stands in for the toolbar while a picture is being cropped, which happens over the text. */
function CropBar({ editor, crop, colors, labels }: { editor: EditorController; crop: CropState; colors: BarColors; labels?: Partial<CropLabels> }) {
  const text = { ...CROP_LABELS, ...labels };
  const { status, shape, width, height } = crop;
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      editor.run('cancelCrop');
      return true;
    });
    return () => back.remove();
  }, [editor]);
  const size = text.cropSize(width, height);
  useEffect(() => {
    if (status !== 'ready') return undefined;
    // Not for every step of a drag.
    const timer = setTimeout(() => AccessibilityInfo.announceForAccessibility(size), 600);
    return () => clearTimeout(timer);
  }, [status, size]);
  const names: Partial<Record<CropShape, string>> = { free: text.shapeFree, original: text.shapeOriginal, '1:1': text.shapeSquare };

  return (
    <Bar colors={colors}>
      <Button label={text.cancelCrop} icon="close" colors={colors} onPress={() => editor.run('cancelCrop')} />
      {status === 'ready' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
          <Button label={text.rotateLeft} icon="rotateLeft" colors={colors} onPress={() => editor.run('rotateCropLeft')} />
          <Button label={text.rotateRight} icon="rotateRight" colors={colors} onPress={() => editor.run('rotateCropRight')} />
          <Button label={text.flip} icon="flip" colors={colors} onPress={() => editor.run('flipCrop')} />
          <Button label={text.flipVertical} icon="flipVertical" colors={colors} onPress={() => editor.run('flipCropVertical')} />
          {SHAPES.map((name) => (
            <Button key={name} label={names[name] ?? text.shape(name)} colors={colors} active={shape === name} onPress={() => editor.run('setCropShape', { shape: name })}>
              {names[name] ?? name}
            </Button>
          ))}
        </ScrollView>
      ) : (
        <View style={styles.summary} accessible accessibilityLiveRegion="polite">
          <Text style={{ color: colors.text }} numberOfLines={2} maxFontSizeMultiplier={1.4}>
            {status === 'loading' ? text.openingPicture : status === 'saving' ? text.savingPicture : text.pictureNotOpened}
          </Text>
        </View>
      )}
      {status === 'ready' ? <Button label={text.applyCrop} colors={colors} active onPress={() => editor.run('applyCrop')}>{text.applyCrop}</Button> : null}
    </Bar>
  );
}

/** For what is selected: begins a comment on it, or opens the one it has. */
function CommentButton({ editor, label, colors }: { editor: EditorController; label: string; colors: BarColors }) {
  const { comment } = useEditorState(editor);
  // Where nobody can write, there is still the one it has.
  const isOn = useSyncExternalStore(editor.subscribe, editor.comments.isOn, editor.comments.isOn);
  if (!isOn || !(comment || editor.comments.canWrite())) return null;
  return <Button label={label} icon="comment" colors={colors} active={comment !== null} onPress={() => (editor.comments.canWrite() ? editor.comments.start() : editor.comments.open(comment!))} />;
}

const SIZES: Array<[ImageSize, string]> = [['small', 'S'], ['medium', 'M'], ['large', 'L'], ['full', 'Full']];

/** Stands in for the toolbar while a picture is selected. */
function ImageBar({ editor, image, colors, labels }: { editor: EditorController; image: ImageState; colors: BarColors; labels?: Partial<ImageLabels & Pick<ToolbarLabels, 'comment'>> }) {
  const text = { ...IMAGE_LABELS, comment: TOOLBAR_LABELS.comment, ...labels };
  const canPick = useSyncExternalStore(editor.subscribe, editor.hasImages, editor.hasImages);
  const [writing, setWriting] = useState<'alt' | 'caption' | null>(null);
  const [value, setValue] = useState('');
  const { id } = image;

  if (id) {
    const failed = image.status === 'failed';
    return (
      <Bar colors={colors}>
        <View style={styles.summary} accessible accessibilityLiveRegion="polite">
          <Text style={{ color: colors.text }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {failed ? text.failed : text.uploading(Math.round(image.progress * 100))}
          </Text>
        </View>
        {failed ? <Button label={text.retry} colors={colors} active onPress={() => editor.retryUpload(id)}>{text.retry}</Button> : null}
        {image.replaces ? (
          <Button label={text.keepOld} icon="close" colors={colors} onPress={() => editor.run('cancelImageChange')} />
        ) : (
          <Button label={text.remove} icon="remove" colors={colors} onPress={() => editor.run('removeImage')} />
        )}
        <Button label={text.done} icon="done" colors={colors} onPress={() => editor.run('deselectImage')} />
      </Bar>
    );
  }

  if (writing) {
    const save = () => {
      editor.run('updateImage', writing === 'alt' ? { alt: value.trim() } : { caption: value.trim() });
      setWriting(null);
    };
    return (
      <Bar colors={colors}>
        <Field
          editor={editor}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          value={value}
          onChangeText={setValue}
          onSubmitEditing={save}
          placeholder={writing === 'alt' ? text.describePlaceholder : text.captionPlaceholder}
          placeholderTextColor={colors.mutedText}
          autoFocus
          returnKeyType="done"
          accessibilityLabel={writing === 'alt' ? text.describe : text.caption}
        />
        <Button label={text.done} colors={colors} active onPress={save}>{text.done}</Button>
      </Bar>
    );
  }

  const write = (what: 'alt' | 'caption') => {
    setValue(image[what]);
    setWriting(what);
  };
  return (
    <Bar colors={colors}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
        {canPick && image.canCrop ? <Button label={text.crop} icon="crop" colors={colors} onPress={() => editor.run('cropImage')} /> : null}
        {canPick ? <Button label={text.replace} icon="replace" colors={colors} onPress={() => void editor.replaceImage()} /> : null}
        {image.canComment ? <CommentButton editor={editor} label={text.comment} colors={colors} /> : null}
        {SIZES.map(([size, short]) => (
          <Button key={size} label={text[size]} colors={colors} active={image.size === size} onPress={() => editor.run('updateImage', { size })}>{short}</Button>
        ))}
        <Button label={text.caption} colors={colors} active={!!image.caption} onPress={() => write('caption')}>{text.caption}</Button>
        <Button label={text.describe} colors={colors} active={!!image.alt} onPress={() => write('alt')}>{text.describe}</Button>
        <Button label={text.alignLeft} icon="alignLeft" colors={colors} active={image.align === 'left'} onPress={() => editor.run('updateImage', { align: 'left' })} />
        <Button label={text.alignCenter} icon="alignCenter" colors={colors} active={image.align === 'center'} onPress={() => editor.run('updateImage', { align: 'center' })} />
        <Button label={text.alignRight} icon="alignRight" colors={colors} active={image.align === 'right'} onPress={() => editor.run('updateImage', { align: 'right' })} />
        <Button label={text.moveUp} icon="moveUp" colors={colors} disabled={!image.canMoveUp} onPress={() => editor.run('moveImageUp')} />
        <Button label={text.moveDown} icon="moveDown" colors={colors} disabled={!image.canMoveDown} onPress={() => editor.run('moveImageDown')} />
        {image.canRestore ? <Button label={text.restore} colors={colors} onPress={() => editor.run('restoreImage')}>{text.restore}</Button> : null}
      </ScrollView>
      <Button label={text.remove} icon="remove" colors={colors} onPress={() => editor.run('removeImage')} />
      <Button label={text.done} icon="done" colors={colors} onPress={() => editor.run('deselectImage')} />
    </Bar>
  );
}

export interface MediaLabels {
  play: string;
  /** Hands the address to your `onLinkPress`. */
  open: string;
  rename: string;
  namePlaceholder: string;
  describeVideoPlaceholder: string;
  captionVideoPlaceholder: string;
  describeAudioPlaceholder: string;
  captionAudioPlaceholder: string;
  removeVideo: string;
  removeFile: string;
  removeAudio: string;
  /** Leaves the video or file as it is, while another is being stored in its place. */
  keepOldVideo: string;
  keepOldFile: string;
  keepOldAudio: string;
  closePlayer: string;
  playing: string;
  /** Opens your `videos.pick`. */
  chooseVideo: string;
  videoAddress: string;
  videoAddressPlaceholder: string;
  addVideo: string;
  /** Puts the video of the address in the place of the selected one. */
  useVideo: string;
  /** Begins a recording. */
  record: string;
  /** Opens your `audio.pick`. */
  chooseAudio: string;
  startingRecording: string;
  recording: string;
  paused: string;
  savingRecording: string;
  pauseRecording: string;
  resumeRecording: string;
  cancelRecording: string;
  /** Ends the recording and adds it to the text. */
  addRecording: string;
  /** For a page that has no video of its own to show. */
  notAVideo: string;
  /** The size of a file. */
  fileSize: (bytes: number) => string;
}

const MEDIA_LABELS: MediaLabels = {
  play: 'Play',
  open: 'Open',
  rename: 'Rename',
  namePlaceholder: 'Name of the file',
  describeVideoPlaceholder: 'What the video shows',
  captionVideoPlaceholder: 'Shown under the video',
  describeAudioPlaceholder: 'What can be heard',
  captionAudioPlaceholder: 'Shown under the recording',
  removeVideo: 'Delete video',
  removeFile: 'Delete file',
  removeAudio: 'Delete recording',
  keepOldVideo: 'Keep the old video',
  keepOldFile: 'Keep the old file',
  keepOldAudio: 'Keep the old recording',
  closePlayer: 'Close the player',
  playing: 'Playing',
  chooseVideo: 'Choose a video',
  videoAddress: 'Address of the video',
  videoAddressPlaceholder: 'YouTube or Vimeo link',
  addVideo: 'Add',
  useVideo: 'Use',
  record: 'Record',
  chooseAudio: 'Choose a recording',
  startingRecording: 'Starting…',
  recording: 'Recording',
  paused: 'Paused',
  savingRecording: 'Saving…',
  pauseRecording: 'Pause',
  resumeRecording: 'Go on recording',
  cancelRecording: 'Delete this recording',
  addRecording: 'Add',
  notAVideo: 'Not a link to a video',
  fileSize: (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`),
};

type AllMediaLabels = Partial<MediaLabels & ImageLabels & Pick<ToolbarLabels, 'cancel' | 'comment'>>;

/** Stands in for the toolbar while a video or a file is selected. */
function MediaBar({ editor, media, colors, labels }: { editor: EditorController; media: MediaState; colors: BarColors; labels?: AllMediaLabels }) {
  const text = { ...IMAGE_LABELS, ...MEDIA_LABELS, comment: TOOLBAR_LABELS.comment, ...labels };
  const canPickFile = useSyncExternalStore(editor.subscribe, editor.hasFiles, editor.hasFiles);
  const canPickAudio = useSyncExternalStore(editor.subscribe, editor.canPickAudio, editor.canPickAudio);
  const hasVideos = useSyncExternalStore(editor.subscribe, editor.hasVideos, editor.hasVideos);
  const [replacing, setReplacing] = useState(false);
  const [writing, setWriting] = useState<'name' | 'description' | 'caption' | null>(null);
  const [value, setValue] = useState('');
  const { id, kind, url } = media;
  const isFile = kind === 'file';
  const isAudio = kind === 'audio';
  const about = [media.name, media.bytes ? text.fileSize(media.bytes) : ''].filter(Boolean).join(' · ');
  const remove = <Button label={isFile ? text.removeFile : isAudio ? text.removeAudio : text.removeVideo} icon="remove" colors={colors} onPress={() => editor.run('removeMedia')} />;
  const done = <Button label={text.done} icon="done" colors={colors} onPress={() => editor.run('deselectMedia')} />;

  if (id) {
    const failed = media.status === 'failed';
    return (
      <Bar colors={colors}>
        <View style={styles.summary} accessible accessibilityLiveRegion="polite">
          <Text style={{ color: colors.text }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{failed ? text.failed : text.uploading(Math.round(media.progress * 100))}</Text>
          {about ? <Text style={{ color: colors.mutedText, fontSize: 12 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{about}</Text> : null}
        </View>
        {failed ? <Button label={text.retry} colors={colors} active onPress={() => editor.retryUpload(id)}>{text.retry}</Button> : null}
        {media.replaces ? <Button label={isFile ? text.keepOldFile : isAudio ? text.keepOldAudio : text.keepOldVideo} icon="close" colors={colors} onPress={() => editor.run('cancelMediaChange')} /> : remove}
        {done}
      </Bar>
    );
  }

  if (writing) {
    const save = () => {
      editor.run('updateMedia', { [writing]: value.trim() });
      setWriting(null);
    };
    return (
      <Bar colors={colors}>
        <Field
          editor={editor}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          value={value}
          onChangeText={setValue}
          onSubmitEditing={save}
          placeholder={
            writing === 'name' ? text.namePlaceholder
            : writing === 'caption' ? (isAudio ? text.captionAudioPlaceholder : text.captionVideoPlaceholder)
            : isAudio ? text.describeAudioPlaceholder : text.describeVideoPlaceholder
          }
          placeholderTextColor={colors.mutedText}
          autoFocus
          returnKeyType="done"
          accessibilityLabel={writing === 'name' ? text.rename : writing === 'caption' ? text.caption : text.describe}
        />
        <Button label={text.done} colors={colors} active onPress={save}>{text.done}</Button>
      </Bar>
    );
  }

  if (replacing) return <VideoBar editor={editor} colors={colors} labels={labels} replaces onClose={() => setReplacing(false)} />;

  const write = (what: 'name' | 'description' | 'caption') => {
    setValue(media[what]);
    setWriting(what);
  };
  const opens = (isFile || kind === 'player') && url && editor.callbacks.onLinkPress;
  return (
    <Bar colors={colors}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
        {kind === 'video' || isAudio ? <Button label={text.play} icon="play" colors={colors} onPress={() => editor.run('playMedia')} /> : null}
        {opens ? <Button label={text.open} icon="open" colors={colors} onPress={() => editor.openLink(url)} /> : null}
        {(isFile && canPickFile) || (isAudio && canPickAudio) ? <Button label={text.replace} icon="replace" colors={colors} onPress={() => void editor.replaceMedia()} /> : null}
        {(kind === 'video' || kind === 'player') && hasVideos ? <Button label={text.replace} icon="replace" colors={colors} onPress={() => setReplacing(true)} /> : null}
        <CommentButton editor={editor} label={text.comment} colors={colors} />
        {isFile ? (
          <>
            <Button label={text.rename} icon="edit" colors={colors} onPress={() => write('name')} />
            {media.bytes ? <Text style={{ color: colors.mutedText, paddingHorizontal: 8 }} maxFontSizeMultiplier={1.4}>{text.fileSize(media.bytes)}</Text> : null}
          </>
        ) : (
          <>
            {isAudio ? null : SIZES.map(([size, short]) => (
              <Button key={size} label={text[size]} colors={colors} active={media.size === size} onPress={() => editor.run('updateMedia', { size })}>{short}</Button>
            ))}
            <Button label={text.caption} colors={colors} active={!!media.caption} onPress={() => write('caption')}>{text.caption}</Button>
            <Button label={text.describe} colors={colors} active={!!media.description} onPress={() => write('description')}>{text.describe}</Button>
            <Button label={text.alignLeft} icon="alignLeft" colors={colors} active={media.align === 'left'} onPress={() => editor.run('updateMedia', { align: 'left' })} />
            <Button label={text.alignCenter} icon="alignCenter" colors={colors} active={media.align === 'center'} onPress={() => editor.run('updateMedia', { align: 'center' })} />
            <Button label={text.alignRight} icon="alignRight" colors={colors} active={media.align === 'right'} onPress={() => editor.run('updateMedia', { align: 'right' })} />
          </>
        )}
        <Button label={text.moveUp} icon="moveUp" colors={colors} disabled={!media.canMoveUp} onPress={() => editor.run('moveMediaUp')} />
        <Button label={text.moveDown} icon="moveDown" colors={colors} disabled={!media.canMoveDown} onPress={() => editor.run('moveMediaDown')} />
      </ScrollView>
      {remove}
      {done}
    </Bar>
  );
}

/** Stands in for the toolbar while a video or a recording plays, which it does over the text. */
function PlayerBar({ editor, colors, labels }: { editor: EditorController; colors: BarColors; labels?: AllMediaLabels }) {
  const text = { ...MEDIA_LABELS, ...labels };
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      editor.run('stopMedia');
      return true;
    });
    return () => back.remove();
  }, [editor]);
  return (
    <Bar colors={colors}>
      <Button label={text.closePlayer} icon="close" colors={colors} onPress={() => editor.run('stopMedia')} />
      <View style={styles.summary}>
        <Text style={{ color: colors.text }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{text.playing}</Text>
      </View>
    </Bar>
  );
}

/** Made here, or taken from the phone. */
function AudioBar({ editor, colors, labels, onClose }: { editor: EditorController; colors: BarColors; labels?: AllMediaLabels; onClose: () => void }) {
  const text = { ...TOOLBAR_LABELS, ...MEDIA_LABELS, ...labels };
  const then = (what: () => Promise<void>) => () => {
    onClose();
    void what();
  };
  return (
    <Bar colors={colors}>
      <Button label={text.record} icon="audio" colors={colors} active onPress={then(() => editor.recordAudio())} />
      <Button label={text.chooseAudio} colors={colors} onPress={then(() => editor.addAudio())}>{text.chooseAudio}</Button>
      <View style={styles.items} />
      <Button label={text.cancel} icon="close" colors={colors} onPress={onClose} />
    </Bar>
  );
}

const clock = (milliseconds: number) => {
  const seconds = Math.floor(milliseconds / 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours}:${two(Math.floor(seconds / 60) % 60)}` : Math.floor(seconds / 60)}:${two(seconds % 60)}`;
};

/** Stands in for the toolbar while something is recorded. The user can go on writing. */
function RecordingBar({ editor, recording, colors, labels }: { editor: EditorController; recording: RecordingState; colors: BarColors; labels?: AllMediaLabels }) {
  const text = { ...MEDIA_LABELS, ...labels };
  const { status, canPause } = recording;
  const [, tick] = useState(0);
  useEffect(() => {
    if (status !== 'recording') return undefined;
    const timer = setInterval(() => tick((count) => count + 1), 250);
    return () => clearInterval(timer);
  }, [status]);
  const said = { starting: text.startingRecording, recording: text.recording, paused: text.paused, saving: text.savingRecording }[status];
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  const running = status === 'recording' || status === 'paused';
  const time = clock(editor.recording.getDuration());
  return (
    <Bar colors={colors}>
      <Button label={text.cancelRecording} icon="remove" colors={colors} onPress={() => editor.recording.cancel()} />
      <View style={[styles.summary, styles.recording]} accessible accessibilityLabel={running ? `${said}, ${time}` : said}>
        <View style={[styles.dot, { backgroundColor: status === 'recording' ? '#dc2626' : colors.mutedText }]} />
        <Text style={[styles.time, { color: colors.text }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{running ? time : said}</Text>
      </View>
      {running && canPause ? (
        <Button
          label={status === 'paused' ? text.resumeRecording : text.pauseRecording}
          icon={status === 'paused' ? 'audio' : 'pause'}
          colors={colors}
          onPress={() => void (status === 'paused' ? editor.recording.resume() : editor.recording.pause())}
        />
      ) : null}
      {running ? <Button label={text.addRecording} colors={colors} active onPress={() => void editor.recording.finish()}>{text.addRecording}</Button> : null}
    </Bar>
  );
}

/** A page about a video would only show an empty box. `insertVideo` takes any address, for one that does not say what it is. */
const isVideoAddress = (url: string) =>
  /^(https?:\/\/)?([\w-]+\.)*(youtube(-nocookie)?\.com|youtu\.be|vimeo\.com)\/./i.test(url) || /^https?:\/\/[^\s?#]+\.(mp4|m4v|mov|webm|ogv)([?#]\S*)?$/i.test(url);

/** One from the phone, or one from the web. */
function VideoBar({ editor, colors, labels, replaces, onClose }: { editor: EditorController; colors: BarColors; labels?: AllMediaLabels; replaces?: boolean; onClose: () => void }) {
  const text = { ...TOOLBAR_LABELS, ...MEDIA_LABELS, ...labels };
  const canPick = useSyncExternalStore(editor.subscribe, editor.canPickVideos, editor.canPickVideos);
  const [url, setUrl] = useState('');
  const [refused, setRefused] = useState(false);
  const add = () => {
    const address = url.trim();
    if (!isVideoAddress(address)) {
      setRefused(true);
      return;
    }
    onClose();
    if (replaces) editor.run('updateMedia', { url: address });
    else editor.run('insertVideo', { url: address });
  };
  return (
    <View style={[styles.sheet, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
      <View style={styles.row2}>
        <Field
          editor={editor}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          value={url}
          onChangeText={(next) => {
            setUrl(next);
            setRefused(false);
          }}
          onSubmitEditing={add}
          placeholder={text.videoAddressPlaceholder}
          placeholderTextColor={colors.mutedText}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          accessibilityLabel={text.videoAddress}
        />
        <Button label={replaces ? text.useVideo : text.addVideo} colors={colors} active={!!url.trim()} disabled={!url.trim()} onPress={add}>{replaces ? text.useVideo : text.addVideo}</Button>
      </View>
      {refused ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 13, paddingHorizontal: 12 }} maxFontSizeMultiplier={1.4}>{text.notAVideo}</Text> : null}
      <View style={styles.line}>
        <Button label={text.cancel} colors={colors} onPress={onClose}>{text.cancel}</Button>
        {canPick ? (
          <Button
            label={text.chooseVideo}
            colors={colors}
            active
            onPress={() => {
              onClose();
              void (replaces ? editor.replaceMedia() : editor.addVideos());
            }}
          >
            {text.chooseVideo}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

export interface TableLabels {
  rows: string;
  columns: string;
  fewer: (what: string) => string;
  more: (what: string) => string;
  insertTable: string;
  headerRow: string;
  headerColumn: string;
  previousCell: string;
  nextCell: string;
  addRowAbove: string;
  addRowBelow: string;
  addColumnLeft: string;
  addColumnRight: string;
  deleteRow: string;
  deleteColumn: string;
  mergeRight: string;
  mergeDown: string;
  splitCell: string;
  deleteTable: string;
  narrowColumn: string;
  widenColumn: string;
  fitTable: string;
  resetTableSize: string;
  /** The groups the tools are in. The fourth is `table`. */
  rowTools: string;
  columnTools: string;
  cellTools: string;
  /** Back to the buttons for the text, from a table. */
  textTools: string;
  /** What is shown beside the icons. The labels above are what a screen reader says. */
  addRowAboveShort: string;
  addRowBelowShort: string;
  headerRowShort: string;
  deleteRowShort: string;
  addColumnLeftShort: string;
  addColumnRightShort: string;
  narrowColumnShort: string;
  widenColumnShort: string;
  headerColumnShort: string;
  deleteColumnShort: string;
  /** These two are in the group of the cell where the screen is too narrow for them beside the groups. */
  previousCellShort: string;
  nextCellShort: string;
  mergeRightShort: string;
  mergeDownShort: string;
  splitCellShort: string;
  fitTableShort: string;
  resetTableSizeShort: string;
  deleteTableShort: string;
}

const TABLE_LABELS: TableLabels = {
  rows: 'Rows',
  columns: 'Columns',
  fewer: (what) => `Fewer ${what.toLowerCase()}`,
  more: (what) => `More ${what.toLowerCase()}`,
  insertTable: 'Insert',
  headerRow: 'Header row',
  headerColumn: 'Header column',
  previousCell: 'Previous cell',
  nextCell: 'Next cell',
  addRowAbove: 'Add row above',
  addRowBelow: 'Add row below',
  addColumnLeft: 'Add column left',
  addColumnRight: 'Add column right',
  deleteRow: 'Delete row',
  deleteColumn: 'Delete column',
  mergeRight: 'Merge with the cell to the right',
  mergeDown: 'Merge with the cell below',
  splitCell: 'Split cell',
  deleteTable: 'Delete table',
  narrowColumn: 'Make column narrower',
  widenColumn: 'Make column wider',
  fitTable: 'Fit table to the screen',
  resetTableSize: 'Reset table size',
  rowTools: 'Row',
  columnTools: 'Column',
  cellTools: 'Cell',
  textTools: 'Text formatting',
  addRowAboveShort: 'Above',
  addRowBelowShort: 'Below',
  headerRowShort: 'Header',
  deleteRowShort: 'Delete',
  addColumnLeftShort: 'Left',
  addColumnRightShort: 'Right',
  narrowColumnShort: 'Narrower',
  widenColumnShort: 'Wider',
  headerColumnShort: 'Header',
  deleteColumnShort: 'Delete',
  previousCellShort: 'Previous',
  nextCellShort: 'Next',
  mergeRightShort: 'Merge right',
  mergeDownShort: 'Merge down',
  splitCellShort: 'Split',
  fitTableShort: 'Fit screen',
  resetTableSizeShort: 'Reset size',
  deleteTableShort: 'Delete',
};

interface TableBarProps {
  editor: EditorController;
  colors: BarColors;
  labels?: Partial<TableLabels & ToolbarLabels>;
  onClose: () => void;
}

/** How large the table is to be. */
function InsertTableBar({ editor, colors, labels, onClose }: TableBarProps) {
  const text = { ...TOOLBAR_LABELS, ...TABLE_LABELS, ...labels };
  const [rows, setRows] = useState(3);
  const [columns, setColumns] = useState(3);
  const [headerRow, setHeaderRow] = useState(true);
  const count = (name: string, value: number, set: (value: number) => void, most: number) => (
    <View style={styles.count}>
      <Button label={text.fewer(name)} colors={colors} disabled={value <= 1} onPress={() => set(value - 1)}>−</Button>
      <Text style={{ color: colors.text }} maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite">{`${name}: ${value}`}</Text>
      <Button label={text.more(name)} colors={colors} disabled={value >= most} onPress={() => set(value + 1)}>+</Button>
    </View>
  );
  // Two lines: in one, a narrow phone hides half of it.
  return (
    <View style={[styles.sheet, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
      <View style={styles.line}>
        {count(text.rows, rows, setRows, 30)}
        {count(text.columns, columns, setColumns, 10)}
      </View>
      <View style={styles.line}>
        <Button label={text.cancel} colors={colors} onPress={onClose}>{text.cancel}</Button>
        <Button label={text.headerRow} colors={colors} active={headerRow} onPress={() => setHeaderRow(!headerRow)}>{text.headerRow}</Button>
        <Button
          label={text.insertTable}
          colors={colors}
          active
          onPress={() => {
            onClose();
            editor.run('insertTable', { rows, columns, headerRow });
          }}
        >
          {text.insertTable}
        </Button>
      </View>
    </View>
  );
}

const TABLE_GROUPS = {
  row: ['addRowAbove', 'addRowBelow', 'headerRow', 'deleteRow'],
  column: ['addColumnLeft', 'addColumnRight', 'narrowColumn', 'widenColumn', 'headerColumn', 'deleteColumn'],
  cell: ['mergeRight', 'mergeDown', 'splitCell'],
  table: ['fitTable', 'resetTableSize', 'deleteTable'],
} as const;
type TableGroup = keyof typeof TABLE_GROUPS;
type TableTool = (typeof TABLE_GROUPS)[TableGroup][number] | 'previousCell' | 'nextCell';
/** The buttons for the cell before and the next one, and the space at the sides of the bar. */
const CELL_BUTTONS = 2 * 44 + 8;
/** As it was last time, so that a bar that opens again does not change before one's eyes. */
let wasNarrow = false;
/** No column gets narrower, in the page. */
const NARROWEST_COLUMN = 48;

/** What can be done to the table the caret is in: what it is about above, and the tools for that below. */
function TableBar({ editor, table, colors, labels, group, onGroup, onText, onHideKeyboard }: Omit<TableBarProps, 'onClose'> & {
  table: TableState;
  group: TableGroup;
  onGroup: (group: TableGroup) => void;
  /** To the buttons for the text. */
  onText: () => void;
  onHideKeyboard?: () => void;
}) {
  const text = { ...TOOLBAR_LABELS, ...TABLE_LABELS, ...labels };
  const groups: Record<TableGroup, string> = { row: text.rowTools, column: text.columnTools, cell: text.cellTools, table: text.table };
  const [width, setWidth] = useState({ bar: 0, text: 0, groups: 0 });
  const measure = (part: keyof typeof width) => (value: number) => setWidth((all) => (all[part] === value ? all : { ...all, [part]: value }));
  // All groups are to be seen: the buttons beside them go into the group of the cell when there is no room.
  if (width.bar && width.text && width.groups) wasNarrow = width.groups + width.text + CELL_BUTTONS > width.bar + 1;
  const isNarrow = wasNarrow;
  const disabled: Partial<Record<TableTool, boolean>> = {
    previousCell: table.row === 1 && table.column === 1,
    mergeRight: !table.canMergeRight,
    mergeDown: !table.canMergeDown,
    splitCell: !table.canSplit,
    narrowColumn: table.columnWidth !== null && table.columnWidth <= NARROWEST_COLUMN,
    resetTableSize: !table.sized,
  };
  const tools: readonly TableTool[] = isNarrow && group === 'cell' ? ['previousCell', 'nextCell', ...TABLE_GROUPS.cell] : TABLE_GROUPS[group];
  return (
    <View>
      <Bar colors={colors} onWidth={measure('bar')}>
        <View onLayout={({ nativeEvent }) => measure('text')(nativeEvent.layout.width)}>
          <Button label={text.textTools} colors={colors} onPress={onText}>Aa</Button>
        </View>
        <ScrollView onContentSizeChange={measure('groups')} horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
          {(Object.keys(TABLE_GROUPS) as TableGroup[]).map((name) => (
            <Button key={name} label={groups[name]} colors={colors} active={name === group} onPress={() => onGroup(name)}>{groups[name]}</Button>
          ))}
        </ScrollView>
        {isNarrow ? null : (
          <>
            <Button label={text.previousCell} icon="previousCell" colors={colors} disabled={disabled.previousCell} onPress={() => editor.run('previousCell')} />
            <Button label={text.nextCell} icon="nextCell" colors={colors} onPress={() => editor.run('nextCell')} />
          </>
        )}
      </Bar>
      <Bar colors={colors}>
        <ScrollView key={group} horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
          {tools.map((name) => (
            <Button
              key={name}
              label={text[name]}
              icon={name === 'deleteTable' ? 'remove' : name}
              caption={text[`${name}Short`]}
              colors={colors}
              active={name === 'headerRow' ? table.headerRow : name === 'headerColumn' ? table.headerColumn : undefined}
              disabled={disabled[name]}
              onPress={() => editor.run(name === 'headerRow' ? 'toggleHeaderRow' : name === 'headerColumn' ? 'toggleHeaderColumn' : name)}
            />
          ))}
        </ScrollView>
        {onHideKeyboard ? <Button label={text.hideKeyboard} icon="hideKeyboard" colors={colors} onPress={onHideKeyboard} /> : null}
      </Bar>
    </View>
  );
}

export interface ColorChoice {
  /** As #rrggbb, so that the one in use can be shown. */
  color: string;
  /** What a screen reader calls it. */
  label: string;
}

/** The web editor's, those that can be read on a light page first. */
const TEXT_COLORS: ColorChoice[] = [
  { color: '#4b5563', label: 'Dark gray' },
  { color: '#b91c1c', label: 'Dark red' },
  { color: '#c2410c', label: 'Dark orange' },
  { color: '#a16207', label: 'Dark yellow' },
  { color: '#15803d', label: 'Dark green' },
  { color: '#1d4ed8', label: 'Dark blue' },
  { color: '#7e22ce', label: 'Dark purple' },
  { color: '#be185d', label: 'Dark pink' },
  { color: '#9ca3af', label: 'Gray' },
  { color: '#ef4444', label: 'Red' },
  { color: '#f97316', label: 'Orange' },
  { color: '#eab308', label: 'Yellow' },
  { color: '#22c55e', label: 'Green' },
  { color: '#3b82f6', label: 'Blue' },
  { color: '#a855f7', label: 'Purple' },
  { color: '#ec4899', label: 'Pink' },
];

const HIGHLIGHT_COLORS: ColorChoice[] = [
  { color: '#fef08a', label: 'Yellow' },
  { color: '#bbf7d0', label: 'Green' },
  { color: '#bfdbfe', label: 'Blue' },
  { color: '#fbcfe8', label: 'Pink' },
  { color: '#fed7aa', label: 'Orange' },
  { color: '#e9d5ff', label: 'Purple' },
  { color: '#fecaca', label: 'Red' },
  { color: '#e5e7eb', label: 'Gray' },
];

export interface StyleLabels {
  back: string;
  noColor: string;
  noHighlight: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  alignJustify: string;
}

const STYLE_LABELS: StyleLabels = {
  back: 'Back',
  noColor: 'No color',
  noHighlight: 'No highlight',
  alignLeft: 'Align left',
  alignCenter: 'Center',
  alignRight: 'Align right',
  alignJustify: 'Justify',
};

const ALIGN_ICONS = { left: 'alignLeft', center: 'alignCenter', right: 'alignRight', justify: 'alignJustify' } as const;

/** A row of colours to tap. */
function ColorBar({
  choices, current, none, back, colors, onPick, onClose,
}: {
  choices: ColorChoice[];
  current: string | null;
  none: string;
  back: string;
  colors: BarColors;
  onPick: (color: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Bar colors={colors}>
      <Button label={back} icon="previous" colors={colors} onPress={onClose} />
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
        <Button label={none} colors={colors} active={current === null} onPress={() => onPick(null)}>{none}</Button>
        {choices.map(({ color, label }) => {
          const selected = current?.toLowerCase() === color.toLowerCase();
          return (
            <Button key={color} label={label} colors={colors} active={selected} onPress={() => onPick(color)}>
              <View style={[styles.swatch, { backgroundColor: color, borderColor: selected ? colors.activeText : colors.border }]} />
            </Button>
          );
        })}
      </ScrollView>
    </Bar>
  );
}

function AlignBar({ editor, current, colors, labels, onClose }: { editor: EditorController; current: TextAlign | null; colors: BarColors; labels?: Partial<StyleLabels>; onClose: () => void }) {
  const text = { ...STYLE_LABELS, ...labels };
  return (
    <Bar colors={colors}>
      <Button label={text.back} icon="previous" colors={colors} onPress={onClose} />
      {(Object.keys(ALIGN_ICONS) as TextAlign[]).map((align) => (
        <Button
          key={align}
          label={text[ALIGN_ICONS[align]]}
          icon={ALIGN_ICONS[align]}
          colors={colors}
          active={current === align}
          // Pressed again, it goes back to the side the text runs from.
          onPress={() => editor.run('align', { align: current === align ? null : align })}
        />
      ))}
    </Bar>
  );
}

export interface MentionLabels {
  suggestions: (count: number) => string;
  loading: string;
  noResults: string;
  searchFailed: string;
  tryAgain: string;
  closeSuggestions: string;
}

const MENTION_LABELS: MentionLabels = {
  suggestions: (count) => `${count} ${count === 1 ? 'suggestion' : 'suggestions'}`,
  loading: 'Searching…',
  noResults: 'No one found',
  searchFailed: 'Could not search',
  tryAgain: 'Try again',
  closeSuggestions: 'Close suggestions',
};

export interface EditoraMentionListProps extends BarProps {
  /** Translations. Those left out are in English. */
  labels?: Partial<MentionLabels>;
  /** A row of your own, in place of the picture, the label and the second line. */
  renderItem?: (item: MentionItem) => ReactNode;
}

/** Who the mention being typed may be. `EditoraToolbar` shows it: put it above a toolbar of your own. */
export function EditoraMentionList({ editor, labels, renderItem, colors: ownColors }: EditoraMentionListProps) {
  const found = useSyncExternalStore(editor.subscribe, editor.getMentions, editor.getMentions);
  const colors = useColors({ editor, colors: ownColors });
  const text = { ...MENTION_LABELS, ...labels };
  const items = found?.items ?? [];
  const status = !found ? null : items.length ? text.suggestions(items.length) : found.status === 'loading' ? text.loading : found.status === 'failed' ? text.searchFailed : text.noResults;
  useEffect(() => {
    // The focus stays in the text: without this, nobody who cannot see the list knows of it.
    if (status && status !== text.loading) AccessibilityInfo.announceForAccessibility(status);
  }, [status, text.loading]);
  if (!found) return null;
  return (
    <View style={[styles.mentions, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
      {items.length ? (
        <ScrollView keyboardShouldPersistTaps="always" style={styles.mentionItems} key={found.trigger + found.query}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => editor.chooseMention(item)}
              focusable={false}
              accessibilityRole="button"
              accessibilityLabel={item.meta ? `${item.label}, ${item.meta}` : item.label}
              style={({ pressed }) => [styles.mention, pressed && { backgroundColor: colors.activeBackground }]}
            >
              {renderItem?.(item) ?? (
                <>
                  <Avatar name={item.label} image={item.image} colors={colors} />
                  <View style={styles.mentionText}>
                    <Text style={{ color: colors.text, fontSize: 16 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{item.label}</Text>
                    {item.meta ? (
                      <Text style={{ color: colors.mutedText, fontSize: 13 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{item.meta}</Text>
                    ) : null}
                  </View>
                </>
              )}
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.summary, styles.mentionStatus]}>
          <Text style={{ color: colors.mutedText, fontSize: 16 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{status}</Text>
          {found.status === 'failed' ? <Button label={text.tryAgain} colors={colors} active onPress={() => editor.retryMentions()}>{text.tryAgain}</Button> : null}
        </View>
      )}
      <Button label={text.closeSuggestions} icon="close" colors={colors} onPress={() => editor.closeMentions()} />
    </View>
  );
}

export interface EditoraToolbarProps extends BarProps {
  items?: Array<ToolbarItem | CustomToolbarItem>;
  /** What the picture button does instead of `editor.addImages()`. */
  onImagePress?: () => void;
  /** Translations. Those left out are in English. */
  labels?: Partial<ToolbarLabels & ImageLabels & MediaLabels & CropLabels & TableLabels & StyleLabels & MentionLabels & CommentLabels>;
  /** A row of your own in the list of who can be mentioned. */
  renderMention?: (item: MentionItem) => ReactNode;
  /** The colours to choose from, in place of the ones there are. */
  textColors?: ColorChoice[];
  highlightColors?: ColorChoice[];
}

/**
 * A row of formatting buttons, to sit right above the keyboard. Above it, who can be mentioned while one is typed, and the
 * comments, which take its place while they are open.
 */
export function EditoraToolbar({ renderMention, ...props }: EditoraToolbarProps) {
  return (
    <>
      <EditoraComments editor={props.editor} colors={props.colors} labels={props.labels} />
      <EditoraMentionList editor={props.editor} colors={props.colors} labels={props.labels} renderItem={renderMention} />
      <Tools {...props} />
    </>
  );
}

function Tools({
  editor, items = DEFAULT_TOOLBAR, onImagePress, labels, colors: ownColors, textColors = TEXT_COLORS, highlightColors = HIGHLIGHT_COLORS,
}: Omit<EditoraToolbarProps, 'renderMention'>) {
  const state = useEditorState(editor);
  const colors = useColors({ editor, colors: ownColors });
  const text = { ...TOOLBAR_LABELS, ...STYLE_LABELS, ...labels };
  const canPick = useSyncExternalStore(editor.subscribe, editor.hasImages, editor.hasImages);
  const hasVideos = useSyncExternalStore(editor.subscribe, editor.hasVideos, editor.hasVideos);
  const hasFiles = useSyncExternalStore(editor.subscribe, editor.hasFiles, editor.hasFiles);
  const canRecord = useSyncExternalStore(editor.subscribe, editor.canRecord, editor.canRecord);
  const canPickAudio = useSyncExternalStore(editor.subscribe, editor.canPickAudio, editor.canPickAudio);
  const recording = useSyncExternalStore(editor.subscribe, editor.recording.getState, editor.recording.getState);
  const canMention = useSyncExternalStore(editor.subscribe, editor.hasMentions, editor.hasMentions);
  const canComment = useSyncExternalStore(editor.subscribe, editor.comments.isOn, editor.comments.isOn);
  const commenting = useSyncExternalStore(editor.subscribe, editor.comments.getPanel, editor.comments.getPanel);
  /** What stands in for the buttons. */
  const scrolled = useRef(0);
  const strip = useRef<ScrollView>(null);
  /** From right to left: how wide the buttons and the room for them are, and how far it is scrolled from the first button. */
  const place = useRef({ content: 0, width: 0, from: 0 });
  const [panel, setPanel] = useState<'insertTable' | 'video' | 'audio' | 'textColor' | 'highlight' | 'align' | null>(null);
  const close = () => setPanel(null);
  const [tableGroup, setTableGroup] = useState<TableGroup>('row');
  /** In a table, the buttons for the text were asked for. */
  const [formatting, setFormatting] = useState(false);
  const inTable = state.table !== null;
  useEffect(() => {
    if (!inTable) setFormatting(false);
  }, [inTable]);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState('');
  const failed = labels?.failed ?? IMAGE_LABELS.failed;
  useEffect(() => editor.onUploadFailed((name) => AccessibilityInfo.announceForAccessibility([name, failed].filter(Boolean).join('. '))), [editor, failed]);

  const closeLink = () => {
    setLinking(false);
    editor.focus();
  };
  const applyLink = () => {
    closeLink();
    if (url.trim()) editor.run('setLink', { url: url.trim() });
    else if (state.link !== null) editor.run('removeLink');
  };

  if (commenting) return null;
  if (recording) return <RecordingBar editor={editor} recording={recording} colors={colors} labels={labels} />;
  if (panel === 'insertTable' && !state.table) return <InsertTableBar editor={editor} colors={colors} labels={labels} onClose={close} />;
  if (state.crop) return <CropBar editor={editor} crop={state.crop} colors={colors} labels={labels} />;
  if (state.image) return <ImageBar editor={editor} image={state.image} colors={colors} labels={labels} />;
  if (state.playing) return <PlayerBar editor={editor} colors={colors} labels={labels} />;
  if (state.media) return <MediaBar key={state.media.id ?? state.media.url} editor={editor} media={state.media} colors={colors} labels={labels} />;
  if (panel === 'video') return <VideoBar editor={editor} colors={colors} labels={labels} onClose={close} />;
  if (panel === 'audio') return <AudioBar editor={editor} colors={colors} labels={labels} onClose={close} />;

  if (panel === 'textColor' || panel === 'highlight') {
    const isText = panel === 'textColor';
    return (
      <ColorBar
        choices={isText ? textColors : highlightColors}
        current={isText ? state.color : state.highlight}
        none={isText ? text.noColor : text.noHighlight}
        back={text.back}
        colors={colors}
        onClose={close}
        onPick={(color) => {
          close();
          editor.run(isText ? 'setTextColor' : 'setHighlight', { color });
        }}
      />
    );
  }
  if (panel === 'align') return <AlignBar editor={editor} current={state.align} colors={colors} labels={labels} onClose={close} />;

  if (linking) {
    return (
      <Bar colors={colors}>
        <Field
          editor={editor}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          value={url}
          onChangeText={setUrl}
          onSubmitEditing={applyLink}
          placeholder={text.linkPlaceholder}
          placeholderTextColor={colors.mutedText}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          accessibilityLabel={text.linkAddress}
        />
        <Button label={text.cancel} colors={colors} onPress={closeLink}>{text.cancel}</Button>
        <Button label={text.applyLink} colors={colors} onPress={applyLink}>{text.applyLink}</Button>
      </Bar>
    );
  }

  const hides = items.includes('hideKeyboard') && state.focused;
  if (state.table && state.editable && !formatting && items.includes('table')) {
    return (
      <TableBar
        editor={editor}
        table={state.table}
        colors={colors}
        labels={labels}
        group={tableGroup}
        onGroup={setTableGroup}
        onText={() => setFormatting(true)}
        onHideKeyboard={hides ? () => editor.blur() : undefined}
      />
    );
  }

  const press = (name: ToolbarItem) => {
    const { command } = ITEMS[name];
    if (command) editor.run(command);
    else if (name === 'image') {
      if (onImagePress) onImagePress();
      else void editor.addImages();
    }
    else if (name === 'mention') {
      if (!state.focused) editor.focus();
      editor.run('startMention');
    }
    else if (name === 'comment') editor.comments.start();
    else if (name === 'table') {
      if (state.table) setFormatting(false);
      else setPanel('insertTable');
    }
    else if (name === 'file') void editor.addFiles();
    else if (name === 'audio') {
      if (canRecord && canPickAudio) setPanel(name);
      else void (canRecord ? editor.recordAudio() : editor.addAudio());
    }
    else if (name === 'video') setPanel(name);
    else if (name === 'textColor' || name === 'highlight' || name === 'align') setPanel(name);
    else if (name === 'hideKeyboard') editor.blur();
    else {
      setUrl(state.link ?? '');
      setLinking(true);
    }
  };
  const button = (name: ToolbarItem) => (
    <Button
      key={name}
      label={text[name]}
      icon={name === 'align' && state.align ? ALIGN_ICONS[state.align] : ITEMS[name].icon}
      colors={colors}
      active={ITEMS[name].active?.(state)}
      disabled={!state.editable || ITEMS[name].disabled?.(state)}
      onPress={() => press(name)}
    >
      {name === 'clearFormatting' ? 'Tx' : null}
    </Button>
  );
  const ordered = state.table && items.includes('table') ? ['table' as const, ...items.filter((item) => item !== 'table')] : items;
  const shown = ordered.filter((item) => item !== 'hideKeyboard' && (item !== 'image' || onImagePress || canPick) && (item !== 'video' || hasVideos) && (item !== 'audio' || canRecord || canPickAudio) && (item !== 'file' || hasFiles) && (item !== 'mention' || canMention) && (item !== 'comment' || canComment));

  return (
    <Bar colors={colors}>
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        style={styles.items}
        contentContainerStyle={styles.row}
        // Back from the colors, say, it is where it was left.
        contentOffset={{ x: scrolled.current, y: 0 }}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          scrolled.current = contentOffset.x;
          if (layoutMeasurement.width === place.current.width) place.current.from = contentSize.width - layoutMeasurement.width - contentOffset.x;
        }}
        ref={strip}
        onContentSizeChange={(width) => {
          place.current.content = width;
        }}
        // The button that hides the keyboard takes room at the end. A phone keeps the distance from the left, so from right to
        // left the first button would leave instead.
        onLayout={({ nativeEvent: { layout } }) => {
          const { content, width, from } = place.current;
          place.current.width = layout.width;
          if (I18nManager.isRTL && width && width !== layout.width) strip.current?.scrollTo({ x: Math.max(0, content - layout.width - from), animated: false });
        }}
      >
        {shown.map((item) =>
          typeof item === 'string' ? (
            button(item)
          ) : (
            <Button key={item.key} label={item.label} colors={colors} active={item.active} disabled={item.disabled} onPress={item.onPress}>
              {item.icon ?? item.label}
            </Button>
          ),
        )}
      </ScrollView>
      {/* Always in reach: an iPhone has no other way to close the keyboard. */}
      {hides ? button('hideKeyboard') : null}
    </Bar>
  );
}

export interface ReviewLabels extends Record<TrackedChange['kind'], string> {
  picture: string;
  video: string;
  audio: string;
  file: string;
  table: string;
  row: string;
  column: string;
  previous: string;
  next: string;
  accept: string;
  reject: string;
  /** For example "3 changes". */
  count: (changes: number) => string;
}

const REVIEW_LABELS: ReviewLabels = {
  insert: 'Added',
  delete: 'Deleted',
  split: 'Added a paragraph break',
  join: 'Removed a paragraph break',
  format: 'Formatting',
  block: 'Changed block',
  'block-delete': 'Deleted block',
  picture: 'Picture',
  video: 'Video',
  audio: 'Recording',
  file: 'File',
  table: 'Table',
  row: 'Row',
  column: 'Column',
  previous: 'Previous change',
  next: 'Next change',
  accept: 'Accept',
  reject: 'Reject',
  count: (changes) => `${changes} ${changes === 1 ? 'change' : 'changes'}`,
};

export interface EditoraReviewBarProps extends BarProps {
  /** May this user accept changes and reject other people's? A reviewer may not. Defaults to true. */
  canResolve?: boolean;
  /** Translations. Those left out are in English. */
  labels?: Partial<ReviewLabels>;
}

/** Steps through the suggested changes and accepts or rejects them. Shows nothing while there are none, while a mention is typed, or while comments are open. */
export function EditoraReviewBar({ editor, canResolve = true, labels, colors: ownColors }: EditoraReviewBarProps) {
  const { changeCount, change, crop, playing } = useEditorState(editor);
  const colors = useColors({ editor, colors: ownColors });
  const text = { ...REVIEW_LABELS, ...labels };
  const mentioning = useSyncExternalStore(editor.subscribe, editor.getMentions, editor.getMentions);
  const commenting = useSyncExternalStore(editor.subscribe, editor.comments.getPanel, editor.comments.getPanel);
  // While someone is chosen, the list needs the room: a phone with its keyboard open shows a few lines.
  // Accepting is not what finishes a crop.
  if (!changeCount || mentioning || commenting || crop || playing) return null;
  return (
    <Bar colors={colors}>
      <Button label={text.previous} icon="previous" colors={colors} onPress={() => editor.run('previousChange')} />
      <Button label={text.next} icon="next" colors={colors} onPress={() => editor.run('nextChange')} />
      <View style={styles.summary} accessible accessibilityLiveRegion="polite">
        <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
          {change ? change.author : text.count(changeCount)}
        </Text>
        {change ? (
          <Text style={{ color: colors.mutedText, fontSize: 12 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {text[change.kind]}
            {change.text || change.object ? `: ${change.text || text[change.object!]}` : ''}
          </Text>
        ) : null}
      </View>
      {canResolve && change ? (
        <>
          <Button label={text.reject} colors={colors} onPress={() => editor.run('rejectChange')}>{text.reject}</Button>
          <Button label={text.accept} colors={colors} active onPress={() => editor.run('acceptChange')}>{text.accept}</Button>
        </>
      ) : null}
    </Bar>
  );
}

const styles = StyleSheet.create({
  items: { flex: 1 },
  row: { alignItems: 'center' },
  row2: { flexDirection: 'row', alignItems: 'center' },
  sheet: { paddingHorizontal: 4, paddingVertical: 2, borderTopWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  count: { flexDirection: 'row', alignItems: 'center' },
  recording: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  // Every digit as wide as the next: the time does not jump.
  time: { fontSize: 17, fontVariant: ['tabular-nums'] },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2 },
  // Android adds vertical padding of its own, which cuts the text off.
  input: { flex: 1, height: 40, marginHorizontal: 8, paddingHorizontal: 10, paddingVertical: 0, borderWidth: 1, borderRadius: 8, fontSize: 16 },
  mentions: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 4, borderTopWidth: StyleSheet.hairlineWidth },
  // Three and a half: that there are more can be seen.
  mentionItems: { flex: 1, maxHeight: 186 },
  mention: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 12, paddingVertical: 4 },
  mentionText: { flex: 1, paddingLeft: 10 },
  mentionStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  summary: { flex: 1, paddingHorizontal: 8 },
});
