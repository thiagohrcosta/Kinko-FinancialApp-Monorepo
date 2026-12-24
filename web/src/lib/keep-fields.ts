import { startTransition, type FormEvent } from "react";

/**
 * React resets a form after its `action` runs, which puts every <select> back
 * to its first value: the screen would show something else than what was sent.
 * Use as `<form onSubmit={keepFields(formAction)}>` to keep what the user chose.
 * `confirmation` returns a question to answer before sending, or null for none.
 */
export function keepFields(formAction: (formData: FormData) => void, confirmation?: (formData: FormData) => string | null) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter);
    const question = confirmation?.(formData);
    if (question && !window.confirm(question)) return;
    startTransition(() => formAction(formData));
  };
}
