const SUPABASE_VARIABLES = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
] as const;

const WORKER_VARIABLES = ["SUPABASE_SERVICE_ROLE_KEY", "QWEN_ASR_SERVICE_TOKEN"] as const;

export type ServiceReadiness = {
  ready: boolean;
  missingVariables: string[];
};

export type RuntimeConfiguration = {
  supabase: ServiceReadiness;
  worker: ServiceReadiness;
};

function readinessFor(
  variables: readonly string[],
  environment: Record<string, string | undefined>,
): ServiceReadiness {
  const missingVariables = variables.filter((variable) => !environment[variable]?.trim());

  return {
    ready: missingVariables.length === 0,
    missingVariables,
  };
}

export function getRuntimeConfiguration(
  environment: Record<string, string | undefined> = process.env,
): RuntimeConfiguration {
  return {
    supabase: readinessFor(SUPABASE_VARIABLES, environment),
    worker: readinessFor(WORKER_VARIABLES, environment),
  };
}
