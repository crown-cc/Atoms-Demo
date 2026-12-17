// Deployment-independent execution defaults. Only actual operator knobs use env.
export function positiveInt(name:string,fallback:number,max=Number.MAX_SAFE_INTEGER) {
  const raw=process.env[name];
  const value=Number(raw);
  return raw && Number.isSafeInteger(value) && value>0 && value<=max ? value : fallback;
}
export const limits=()=>({
  maxSteps:24,
  maxSearches:8,
  maxWrites:5,
  searchTimeout:20000,
  searchCandidates:20,
  searchResults:8,
  promptLength:20000,
  requestRate:30,
});
export const attachmentLimits=()=>({
  file:64*1024*1024,
  project:1024*1024*1024,
  concurrent:4,
  readChars:32000,
});
