/**
 * Schema options that answer every failed check with one message. The message
 * is read when validation runs, so it is in the language of that moment:
 *
 *   z.string(says(() => t`Enter a name.`)).min(1)
 */
export const says = (message: () => string) => ({ errorMap: () => ({ message: message() }) })
