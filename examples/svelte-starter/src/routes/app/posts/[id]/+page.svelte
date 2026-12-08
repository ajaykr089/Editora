<script lang="ts">
  import PostEditor from "#lib/components/PostEditor.svelte";

  let { data } = $props();
</script>

<!-- A new editor for each post, so moving from one post to another starts from that post's content. -->
{#key data.post.id}
  <PostEditor post={data.post} />
{/key}
