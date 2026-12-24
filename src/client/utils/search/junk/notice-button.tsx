export const NoticeButton = ({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}): JSX.Element => (
  <button type="button" class="degoog-link-btn" onClick={onClick}>
    {label}
  </button>
);
