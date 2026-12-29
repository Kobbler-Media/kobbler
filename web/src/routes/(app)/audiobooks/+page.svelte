<script lang="ts">
	import BookLibrary from '#lib/books/BookLibrary.svelte';

	let { data } = $props();
</script>

<BookLibrary audio {data} />
