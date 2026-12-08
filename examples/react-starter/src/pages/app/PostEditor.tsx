// Write or edit a blog post with the Editora rich text editor.
import { useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate, useParams } from "react-router";
import { Alert, Button, Card, Icon, Input, Select, Skeleton, useAlertDialog } from "@editora/ui-react";
import { EditoraEditor } from "@editora/react";
import {
  BlockquotePlugin,
  BoldPlugin,
  ClearFormattingPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  StrikethroughPlugin,
  TablePlugin,
  UnderlinePlugin,
} from "@editora/plugins/lite";
import "@editora/themes/themes/default.css";
import "@editora/themes/themes/dark.css";
import "@editora/plugins/styles.css";
import { deletePost, getPost, savePost, type PostStatus } from "../../api/posts";
import { ApiError, type FieldErrors } from "../../api/store";
import { useAuth } from "../../lib/auth-context";
import { focusFirstError } from "../../lib/form-errors";
import { usePageTitle } from "../../lib/page";
import { useIsDark } from "../../components/Site";

// Created once, outside the component, so the editor is not rebuilt on every render.
// Only what src/lib/sanitize.ts keeps: add a plugin here and its tags there.
const PLUGINS = [
  HistoryPlugin(),
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  StrikethroughPlugin(),
  ListPlugin(),
  BlockquotePlugin(),
  LinkPlugin(),
  TablePlugin(),
  ClearFormattingPlugin(),
];
const TOOLBAR = {
  items: "undo redo | heading | bold italic underline strikethrough | bullist numlist blockquote | link table | clearFormatting",
  sticky: true,
};

type Values = { title: string; body: string; status: PostStatus };

export function PostEditor() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const dialogs = useAlertDialog();
  const dark = useIsDark();
  const labelId = useId();
  const errorId = useId();

  const [values, setValues] = useState<Values | null>(id ? null : { title: "", body: "", status: "draft" });
  const [saved, setSaved] = useState<{ slug: string; status: PostStatus } | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string }>();
  const [saving, setSaving] = useState(false);
  usePageTitle(id ? "Edit post" : "New post");

  useEffect(() => {
    if (!id) return;
    let live = true;
    getPost(id).then(
      (post) => {
        if (!live) return;
        setValues({ title: post.title, body: post.body, status: post.status });
        setSaved({ slug: post.slug, status: post.status });
      },
      (error: Error) => live && setLoadError(error.message),
    );
    return () => {
      live = false;
    };
  }, [id]);

  if (loadError) return <Alert tone="danger" title="This post did not load" description={loadError} />;
  if (!values) return <Skeleton count={8} aria-label="Loading the post" />;

  const change = (patch: Partial<Values>) => setValues((current) => ({ ...current!, ...patch }));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setErrors({});
    setMessage(undefined);
    try {
      const post = await savePost(id ?? null, values, user?.name ?? "");
      setSaved({ slug: post.slug, status: post.status });
      setMessage({ tone: "success", text: post.status === "published" ? "Saved and published on the blog." : "Saved as a draft." });
      if (!id) navigate(`/app/posts/${post.id}`, { replace: true });
    } catch (problem) {
      if (problem instanceof ApiError) {
        setMessage({ tone: "danger", text: problem.message });
        flushSync(() => setErrors(problem.fields));
        focusFirstError(form);
      } else setMessage({ tone: "danger", text: "The post was not saved. Try again." });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const answer = await dialogs.confirm({
      title: `Delete “${values.title}”?`,
      description: "The post is removed from the blog and cannot be brought back.",
      confirmText: "Delete post",
      cancelText: "Keep it",
      tone: "danger",
    });
    if (answer.action !== "confirm") return;
    await deletePost(id!);
    navigate("/app/posts", { state: { message: "The post was deleted." } });
  };

  return (
    <>
      <header className="page-head with-actions">
        <div>
          <h1>{id ? "Edit post" : "New post"}</h1>
          <p className="muted">
            {saved?.status === "published" ? "Published on the blog." : "A draft: only people who can sign in see it."}
          </p>
        </div>
        {saved?.status === "published" ? (
          <Button variant="secondary" href={`/blog/${saved.slug}`}>
            <Icon slot="prefix" name="external-link" decorative /> View on the blog
          </Button>
        ) : null}
      </header>

      {message ? <Alert tone={message.tone} title={message.text} dismissible onClose={() => setMessage(undefined)} /> : null}

      <Card>
        <form className="stack" onSubmit={submit} noValidate>
          <Input
            name="title"
            label="Title"
            required
            maxlength={140}
            value={values.title}
            onChange={(value: string) => change({ title: value })}
            error={errors.title}
            validation={errors.title ? "error" : undefined}
          />

          <div className={`editor-field${errors.body ? " has-error" : ""}`}>
            <span className="field-label" id={labelId}>
              Post <span className="required" aria-hidden="true">*</span>
            </span>
            {/* The editor's themes apply inside an element with data-theme: keep it with the page. */}
            <div data-theme={dark ? "dark" : "light"}>
              <EditoraEditor
                defaultValue={values.body}
                onChange={(html) => change({ body: html })}
                plugins={PLUGINS}
                toolbar={TOOLBAR}
                placeholder="Write your post…"
                content={{ minHeight: 320 }}
                ariaLabelledBy={labelId}
                ariaDescribedBy={errors.body ? errorId : undefined}
                ariaInvalid={!!errors.body}
              />
            </div>
            {errors.body ? (
              <p className="field-error" id={errorId}>
                {errors.body}
              </p>
            ) : null}
          </div>

          <Select
            name="status"
            label="Status"
            value={values.status}
            description="Published posts appear on the blog."
            onValueChange={(value: string) => change({ status: value as PostStatus })}
          >
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </Select>

          <div className="form-actions">
            <Button type="submit" loading={saving}>
              {id ? "Save changes" : "Save post"}
            </Button>
            <Button variant="ghost" href="/app/posts">
              Cancel
            </Button>
          </div>
        </form>
      </Card>

      {id ? (
        <Card>
          <div className="danger-zone">
            <div>
              <h2>Delete this post</h2>
              <p className="muted">It is removed from the blog and cannot be brought back.</p>
            </div>
            <Button variant="danger" onClick={remove}>
              <Icon slot="prefix" name="trash" decorative /> Delete post
            </Button>
          </div>
        </Card>
      ) : null}
    </>
  );
}
