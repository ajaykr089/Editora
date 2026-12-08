<script setup lang="ts">
// The publishing workflow: the checks a post goes through before it is published. Edit the steps on the
// canvas, then test the workflow on one of the posts to see which path it takes and why.
import "@editora/workflow"; // defines <editora-workflow>
import type { WorkflowActionDetail, WorkflowGraph, WorkflowRun } from "@editora/workflow";
import { ref, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import { listPosts } from "../../api/posts";
import { defaultWorkflow, getWorkflow, publishingStepTypes, runWorkflow, saveWorkflow } from "../../api/workflow";
import { useIsDark } from "../../lib/theme-state";
import { useRequest } from "../../lib/use-request";

const router = useRouter();
const dark = useIsDark();
const { data: saved, error } = useRequest(() => getWorkflow());
const { data: posts } = useRequest(() => listPosts());
const graph = shallowRef<WorkflowGraph>();
const run = shallowRef<WorkflowRun | null>(null);
const postId = ref("");
const running = ref(false);
const status = ref("");
let runs = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

watch(saved, (value) => (graph.value = value));
watch(posts, (list) => {
  if (list?.length && !postId.value) postId.value = list[0].id;
});

// Save a moment after the last edit, like a document would.
function onChange(event: Event) {
  graph.value = (event as CustomEvent<{ graph: WorkflowGraph }>).detail.graph;
  status.value = "Saving…";
  clearTimeout(timer);
  const next = graph.value;
  timer = setTimeout(() => saveWorkflow(next).then(() => (status.value = "Saved")), 500);
}

async function testRun() {
  const post = posts.value?.find((p) => p.id === postId.value);
  if (!graph.value || !post) return;
  running.value = true;
  try {
    run.value = await runWorkflow(graph.value, post, ++runs);
  } finally {
    running.value = false;
  }
}

function onAction(event: Event) {
  const { action } = (event as CustomEvent<WorkflowActionDetail>).detail;
  if (action === "edit") run.value = null;
  else if (action === "rerun" || action === "test-run" || action === "run-from") void testRun();
  else if (action === "output-action") router.push(`/app/posts/${postId.value}`);
}

function startFromSample() {
  run.value = null;
  graph.value = defaultWorkflow();
  void saveWorkflow(graph.value).then(() => (status.value = "Saved"));
}
</script>

<template>
  <header class="page-head">
    <h1>Publishing workflow</h1>
    <p class="muted">
      The checks a post goes through before it is published. Drag steps in from the left, and test the workflow on a post.
    </p>
  </header>
  <div class="workflow-toolbar">
    <ui-select label="Test on" :value="postId" @change="postId = ($event.target as HTMLSelectElement).value">
      <option v-for="post in posts ?? []" :key="post.id" :value="post.id">{{ post.title }}</option>
    </ui-select>
    <ui-button v-if="run" variant="secondary" @click="run = null">
      <ui-icon slot="prefix" name="pencil" decorative></ui-icon> Edit workflow
    </ui-button>
    <ui-button :disabled="!graph || !postId || running" @click="testRun">
      <ui-icon slot="prefix" name="play" decorative></ui-icon> {{ running ? "Running…" : run ? "Run again" : "Test run" }}
    </ui-button>
  </div>

  <ui-alert
    v-if="run"
    :tone="run.status?.tone === 'success' ? 'success' : 'warning'"
    :title="`${run.label}: ${run.status?.label}`"
    :description="`${run.meta}. A test run checks the post and changes nothing.`"
  ></ui-alert>

  <p v-if="error" role="alert">The workflow did not load: {{ error.message }}</p>
  <ui-skeleton v-else-if="!graph" count="6" aria-label="Loading the workflow"></ui-skeleton>
  <div v-else class="workflow-frame">
    <!-- Data goes in as properties (.prop); theme and mode are attributes. -->
    <editora-workflow
      :value.prop="graph"
      :stepTypes.prop="publishingStepTypes"
      :run.prop="run"
      :header.prop="false"
      :selected.prop="'a11y'"
      :theme="dark ? 'dark' : 'light'"
      :mode="run ? 'run' : 'edit'"
      @change="onChange"
      @action="onAction"
    ></editora-workflow>
  </div>

  <footer class="workflow-foot muted">
    <span aria-live="polite">{{ status }}</span>
    <ui-badge tone="neutral">{{ graph?.nodes.length ?? 0 }} steps</ui-badge>
    <ui-button variant="ghost" size="sm" @click="startFromSample">Start from the sample</ui-button>
  </footer>
</template>
