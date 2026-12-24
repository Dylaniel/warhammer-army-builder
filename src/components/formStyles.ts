/** Shared look of the army form's labels and fields, so the modals and the selects match. */

/** A form row's label. Narrow: the longest one-line label ("Detachment") fits in it. */
export const FORM_LABEL_CLASS =
  'w-20 shrink-0 whitespace-nowrap text-sm font-medium mr-2 text-of-muted dark:text-of-muted-dark';

/**
 * The look of a text input or a select (no sizing). Inputs add `min-w-0 flex-1 text-ellipsis`;
 * selects add `pr-7` after it (the arrow's room) and their own disabled classes.
 */
export const FORM_FIELD_CLASS =
  'px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark placeholder:text-of-subtle dark:placeholder:text-of-subtle-dark focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark';
