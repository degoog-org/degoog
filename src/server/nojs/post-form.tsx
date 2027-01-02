export const PostForm = ({
  id,
  action,
  fields,
}: {
  id: string;
  action: string;
  fields: [string, string][];
}): JSX.Element => (
  <form id={id} action={action} method="post" hidden>
    {fields.map(([name, value]) => (
      <input type="hidden" name={name} value={value} />
    ))}
  </form>
);
