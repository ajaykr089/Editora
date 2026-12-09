import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Badge, Button, Icon, Select, Skeleton } from "@editora/ui-react";
import { WorkflowBuilder } from "@editora/workflow/react";
import type { WorkflowActionDetail, WorkflowBuilder as Builder, WorkflowGraph, WorkflowRun } from "@editora/workflow";
import { listPosts } from "../../api/posts";
import { defaultWorkflow, getWorkflow, publishingStepTypes, runWorkflow, saveWorkflow } from "../../api/workflow";
import { usePageTitle } from "../../lib/page";
import { useRequest } from "../../lib/use-request";
import { isDark, onThemeChange } from "../../lib/theme";

/**
 * The publishing workflow: the checks a post goes through before it is published. Edit the steps on the
 * canvas, then test the workflow on one of the posts to see which path it takes and why.
 */
export function Workflow() {
  usePageTitle("Workflow");
  const { data: saved, error } = useRequest(() => getWorkflow(), []);
  const { data: posts } = useRequest(() => listPosts(), []);
  const [graph, setGraph] = useState<WorkflowGraph | null>(null);
  const [postId, setPostId] = useState("");
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [dark, setDark] = useState(isDark);
  const builder = useRef<Builder>(null);
  const runs = useRef(0);
  const navigate = useNavigate();

  useEffect(() => onThemeChange(() => setDark(isDark())), []);
  useEffect(() => {
    if (saved) setGraph(saved);
  }, [saved]);
  useEffect(() => {
    if (posts?.length && !postId) setPostId(posts[0].id);
  }, [posts, postId]);

  // Save a moment after the last edit, like a document would.
  useEffect(() => {
    if (!graph || graph === saved) return;
    setStatus("Saving…");
    const timer = setTimeout(() => saveWorkflow(graph).then(() => setStatus("Saved")), 500);
    return () => clearTimeout(timer);
  }, [graph, saved]);

  async function testRun() {
    const post = posts?.find((p) => p.id === postId);
    if (!graph || !post) return;
    setRunning(true);
    try {
      setRun(await runWorkflow(graph, post, ++runs.current));
    } finally {
      setRunning(false);
    }
  }

  function onAction({ action }: WorkflowActionDetail) {
    if (action === "edit") setRun(null);
    else if (action === "rerun" || action === "test-run" || action === "run-from") void testRun();
    else if (action === "output-action") navigate(`/app/posts/${postId}`);
  }

  return (
    <>
      <header className="page-head">
        <h1>Publishing workflow</h1>
        <p className="muted">
          The checks a post goes through before it is published. Drag steps in from the left, and test the workflow on a post.
        </p>
      </header>
      <div className="workflow-toolbar">
        <Select label="Test on" value={postId} onValueChange={(value: string) => setPostId(value)}>
          {(posts ?? []).map((post) => (
            <option key={post.id} value={post.id}>
              {post.title}
            </option>
          ))}
        </Select>
        {run ? (
          <Button variant="secondary" onClick={() => setRun(null)}>
            <Icon slot="prefix" name="pencil" decorative /> Edit workflow
          </Button>
        ) : null}
        <Button onClick={testRun} disabled={!graph || !postId || running}>
          <Icon slot="prefix" name="play" decorative /> {running ? "Running…" : run ? "Run again" : "Test run"}
        </Button>
      </div>

      {run ? (
        <Alert
          tone={run.status?.tone === "success" ? "success" : "warning"}
          title={`${run.label}: ${run.status?.label}`}
          description={`${run.meta}. A test run checks the post and changes nothing.`}
        />
      ) : null}

      {error ? (
        <p role="alert">The workflow did not load: {error.message}</p>
      ) : !graph ? (
        <Skeleton count={6} aria-label="Loading the workflow" />
      ) : (
        <div className="workflow-frame">
          <WorkflowBuilder
            ref={builder}
            value={graph}
            onChange={(next) => setGraph(next)}
            stepTypes={publishingStepTypes}
            mode={run ? "run" : "edit"}
            run={run}
            theme={dark ? "dark" : "light"}
            header={false}
            selected="a11y"
            onAction={onAction}
          />
        </div>
      )}

      <footer className="workflow-foot muted">
        <span aria-live="polite">{status}</span>
        <Badge tone="neutral">{graph?.nodes.length ?? 0} steps</Badge>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            const fresh = defaultWorkflow();
            setRun(null);
            setGraph(fresh);
            builder.current?.setValue(fresh);
          }}
        >
          Start from the sample
        </Button>
      </footer>
    </>
  );
}
