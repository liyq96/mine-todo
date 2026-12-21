type TodoProgressRingProps = {
  percent: number;
  label: string;
  size?: number;
  className?: string;
};

const RADIUS = 7.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function TodoProgressRing({
  percent,
  label,
  size = 16,
  className = '',
}: TodoProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const isComplete = clamped >= 100;
  const isStarted = clamped > 0 && clamped < 100;
  const dashOffset = CIRCUMFERENCE * (1 - clamped / 100);

  return (
    <span
      className={`todo-progress-ring${isComplete ? ' is-complete' : isStarted ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      title={label}
    >
      <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
        <circle className="todo-progress-ring__track" cx="10" cy="10" r={RADIUS} />
        {clamped > 0 ? (
          <circle
            className="todo-progress-ring__arc"
            cx="10"
            cy="10"
            r={RADIUS}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        ) : null}
      </svg>
    </span>
  );
}
