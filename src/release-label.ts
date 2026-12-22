/** Commit and build day for the footer; null for local builds that carry no complete release data. */
export function releaseLabel(commit:string|undefined,builtAt:string|undefined,locale:string):{commit:string;date:string}|null{
  if(!commit||!/^[0-9a-f]{7,40}$/i.test(commit)||!builtAt)return null;
  const built=new Date(builtAt);
  if(Number.isNaN(built.getTime()))return null;
  // UTC, so the day matches the build time the API reports whatever the reader's time zone.
  return {commit:commit.slice(0,7).toLowerCase(),date:built.toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})};
}
