// Centralised deployment policy. Positive integers with conservative defaults.
export function positiveInt(name:string,fallback:number,max=Number.MAX_SAFE_INTEGER) {
  const raw=process.env[name];
  const value=Number(raw);
  return raw && Number.isSafeInteger(value) && value>0 && value<=max ? value : fallback;
}
export const limits=()=>{
  const maxSteps=positiveInt("AGENT_MAX_STEPS",6,32);
  return {
    maxSteps,
    maxSearches:Math.min(positiveInt("AGENT_MAX_SEARCH_CALLS",3,20),Math.max(0,maxSteps-1)),
    maxWrites:positiveInt("AGENT_MAX_WRITE_ATTEMPTS",2,8),
    generationTimeout:positiveInt("AGENT_TIMEOUT_MS",210000,900000),
    searchTimeout:positiveInt("SEARCH_TIMEOUT_MS",9000,60000),
    searchCandidates:positiveInt("SEARCH_CANDIDATE_LIMIT",20,50),
    searchResults:positiveInt("SEARCH_RESULT_LIMIT",5,20),
    artifactBytes:positiveInt("MAX_ARTIFACT_BYTES",196608,524288),
    outputTokens:positiveInt("AGENT_MAX_OUTPUT_TOKENS",32768,65536),
    planningTokens:positiveInt("PLANNER_MAX_OUTPUT_TOKENS",2048,8192),
    promptLength:positiveInt("MAX_PROMPT_LENGTH",3000,10000),
    requestRate:positiveInt("MAX_REQUESTS_PER_MINUTE",8,100),
  };
};
