// block: A CMS post editor: title, slug, excerpt and body, with status, publish date and tags beside them.
import * as React from 'react';
import { Alert, Box, Button, Card, Flex, Input, NativeSelect, Text, Textarea } from '@editora/ui-react';
import { EditoraEditor } from '@editora/react';
import {
  BlockquotePlugin,
  BoldPlugin,
  ClearFormattingPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  MarkdownShortcutsPlugin,
  TablePlugin,
  UnderlinePlugin,
} from '@editora/plugins/lite';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

const PLUGINS = [
  HistoryPlugin(),
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  ListPlugin(),
  BlockquotePlugin(),
  LinkPlugin(),
  TablePlugin(),
  ClearFormattingPlugin(),
  MarkdownShortcutsPlugin(),
];
const TOOLBAR = { items: 'undo redo | heading | bold italic underline | bullist numlist blockquote | link table | clearFormatting', sticky: true };

export type PostStatus = 'draft' | 'scheduled' | 'published';

export type Post = {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  status: PostStatus;
  /** For a scheduled post: when it goes live, as the date input gives it (YYYY-MM-DDTHH:mm, local time). */
  publishAt: string;
  tags: string[];
};

export type PostEditorBlockProps = {
  defaultValue?: Partial<Post>;
  /** Save the post. Throw (or reject) with a message to show it to the author. */
  onSave?: (post: Post) => void | Promise<void>;
};

const EMPTY: Post = { title: '', slug: '', excerpt: '', body: '', status: 'draft', publishAt: '', tags: [] };

const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

const isEmpty = (html: string) => !html.replace(/<(img|iframe|video|table|hr)\b/gi, 'x').replace(/<[^>]+>|&nbsp;|\s/g, '');

function validate(post: Post): Partial<Record<keyof Post, string>> {
  const errors: Partial<Record<keyof Post, string>> = {};
  if (!post.title.trim()) errors.title = 'Give the post a title.';
  if (!post.slug) errors.slug = 'The address needs at least one letter or number.';
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(post.slug)) errors.slug = 'Use lowercase letters, numbers and hyphens.';
  if (post.status !== 'draft' && isEmpty(post.body)) errors.body = 'Write something before publishing.';
  if (post.status === 'scheduled' && !post.publishAt) errors.publishAt = 'Pick when the post goes live.';
  else if (post.status === 'scheduled' && new Date(post.publishAt).getTime() <= Date.now()) errors.publishAt = 'Pick a time in the future.';
  return errors;
}

/** Writes a post: the content on the left, the publishing settings on the right (below on phones). */
export function PostEditorBlock({ defaultValue, onSave }: PostEditorBlockProps) {
  const [post, setPost] = React.useState<Post>({ ...EMPTY, ...defaultValue });
  // The slug follows the title until the author edits it (or the post already had one).
  const [slugEdited, setSlugEdited] = React.useState(Boolean(defaultValue?.slug));
  const [errors, setErrors] = React.useState<Partial<Record<keyof Post, string>>>({});
  const [message, setMessage] = React.useState<{ tone: 'success' | 'danger'; text: string }>();
  const [saving, setSaving] = React.useState(false);
  const bodyError = React.useId();

  const change = (patch: Partial<Post>) => {
    setPost((current) => {
      const next = { ...current, ...patch };
      if (patch.title !== undefined && !slugEdited) next.slug = slugify(patch.title);
      return next;
    });
    // A field that was wrong stops saying so once it changes.
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch) as (keyof Post)[]) delete next[key];
      if (patch.title !== undefined && !slugEdited) delete next.slug;
      return next;
    });
  };

  const save = async (status: PostStatus) => {
    const next = { ...post, status };
    const found = validate(next);
    setErrors(found);
    setMessage(undefined);
    if (Object.keys(found).length) {
      setMessage({ tone: 'danger', text: 'Fix the highlighted fields first.' });
      return;
    }
    setSaving(true);
    try {
      await onSave?.(next);
      // Only a save that went through changes the status (a failed Publish leaves a draft a draft).
      setPost((current) => ({ ...current, status }));
      const text = status === 'published' ? 'Published.' : status === 'scheduled' ? `Scheduled for ${new Date(next.publishAt).toLocaleString()}.` : 'Draft saved.';
      setMessage({ tone: 'success', text });
    } catch (error) {
      setMessage({ tone: 'danger', text: error instanceof Error ? error.message : 'The post was not saved.' });
    } finally {
      setSaving(false);
    }
  };

  const publishLabel = post.status === 'scheduled' ? 'Schedule' : post.status === 'published' ? 'Update' : 'Publish';
  return (
    <Box style={{ display: 'flex', flexWrap: 'wrap', gap: 24, padding: 24, alignItems: 'flex-start' }}>
      <Box style={{ flex: '3 1 480px', display: 'grid', gap: 16, minWidth: 0 }}>
        <Input label="Title" value={post.title} onInput={(title) => change({ title })} error={errors.title ?? ''} required />
        <Input
          label="Address"
          description={`/blog/${post.slug || 'your-post'}`}
          value={post.slug}
          onInput={(slug) => {
            setSlugEdited(true);
            change({ slug: slug.toLowerCase().replace(/\s+/g, '-') });
          }}
          error={errors.slug ?? ''}
        />
        <Textarea
          label="Excerpt"
          description="Shown in lists and link previews."
          value={post.excerpt}
          onInput={(excerpt) => change({ excerpt })}
          rows={2}
          maxlength={200}
          style={{ width: '100%', maxWidth: 'none' }}
        />
        <Box style={{ display: 'grid', gap: 6 }}>
          <Text inline weight="medium" aria-hidden="true">Body</Text>
          <EditoraEditor
            defaultValue={post.body}
            onChange={(body) => change({ body })}
            plugins={PLUGINS}
            toolbar={TOOLBAR}
            ariaLabel="Body"
            ariaDescribedBy={errors.body ? bodyError : undefined}
            ariaInvalid={Boolean(errors.body)}
            placeholder="Write the post…"
          />
          {errors.body ? <Text id={bodyError} size="sm" tone="danger">{errors.body}</Text> : null}
        </Box>
      </Box>

      <Card style={{ flex: '1 1 260px', position: 'sticky', top: 16 }}>
        <Card.Header>
          <Card.Title as="h2">Publishing</Card.Title>
        </Card.Header>
        <Box style={{ display: 'grid', gap: 16 }}>
          <Box style={{ display: 'grid', gap: 6 }}>
            <label htmlFor="post-status" style={{ fontSize: 14, fontWeight: 600, lineHeight: '20px', color: 'var(--ui-color-muted, #526175)' }}>Status</label>
            <NativeSelect>
              <select id="post-status" value={post.status} onChange={(event) => change({ status: event.target.value as PostStatus })}>
                <option value="draft">Draft</option>
                <option value="scheduled">Scheduled</option>
                <option value="published">Published</option>
              </select>
            </NativeSelect>
          </Box>
          {post.status === 'scheduled' ? (
            <Input type="datetime-local" label="Goes live" value={post.publishAt} onInput={(publishAt) => change({ publishAt })} error={errors.publishAt ?? ''} />
          ) : null}
          <Input
            label="Tags"
            description="Separate them with commas."
            defaultValue={post.tags.join(', ')}
            onCommit={(text) => change({ tags: [...new Set(text.split(',').map((tag) => tag.trim()).filter(Boolean))] })}
          />
          {/* Next to the buttons, where the eye is after pressing one. */}
          {message ? <Alert tone={message.tone} title={message.text} dismissible onClose={() => setMessage(undefined)} /> : null}
          <Flex style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button variant="secondary" onClick={() => save('draft')} disabled={saving}>Save draft</Button>
            <Button onClick={() => save(post.status === 'draft' ? 'published' : post.status)} disabled={saving}>{publishLabel}</Button>
          </Flex>
        </Box>
      </Card>
    </Box>
  );
}

export default PostEditorBlock;
