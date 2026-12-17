interface Props {
  title: string;
  symptom: string;
  steps: string[];
  tools: string;
}

export function ScenarioHeader({ title, symptom, steps, tools }: Props) {
  return (
    <div className="card mb-3">
      <div className="card-body">
        <h2 className="card-title mb-1">{title}</h2>
        <p className="text-secondary mb-2">{symptom}</p>
        <ol className="mb-2">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="small text-secondary">Suggested tools: {tools}</div>
      </div>
    </div>
  );
}
