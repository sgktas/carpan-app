import {SiteHeader,type HeaderFilter} from './SiteHeader';

/** The name the pages already use for the shared menu. */
export function ArcTerminalHeader({active='overview',filter}:{active?:string;filter?:HeaderFilter}){return <SiteHeader active={active} filter={filter}/>;}
