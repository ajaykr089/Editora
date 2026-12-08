// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
  namespace App {
    interface PageState {
      /** A message for the page we move to, such as "The post was deleted." */
      message?: string;
    }
  }
}

export {};
