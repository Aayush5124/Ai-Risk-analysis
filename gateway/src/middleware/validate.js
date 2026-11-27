/** Zod body validation -> 422 with field-level messages. */
export const validate = (schema, source = 'body') => (req, res, next) => {
  const r = schema.safeParse(req[source] ?? {});
  if (!r.success) {
    return res.status(422).json({
      error: 'validation_failed',
      message: 'Some fields are invalid.',
      fields: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (source === 'body') req.body = r.data;
  else req.valid = r.data;
  return next();
};
