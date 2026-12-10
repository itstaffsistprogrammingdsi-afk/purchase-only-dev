export default function WorkflowSteps({
  steps,
  completed,
}: {
  steps: string[]
  completed: number
}) {
  return (
    <ol className="workflow-steps" aria-label="Progres alur kerja">
      {steps.map((step, index) => {
        const state =
          index < completed ? 'is-done' : index === completed ? 'is-current' : 'is-upcoming'
        return (
          <li
            className={`workflow-steps__item ${state}`}
            key={step}
            aria-current={index === completed ? 'step' : undefined}
          >
            <span className="workflow-steps__dot" aria-hidden="true" />
            <span className="workflow-steps__label">{step}</span>
            {index < steps.length - 1 && (
              <span className="workflow-steps__line" aria-hidden="true" />
            )}
          </li>
        )
      })}
    </ol>
  )
}
