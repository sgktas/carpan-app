import {Component,type ReactNode} from 'react';
import {needsDocumentReload} from '../chunk-reload';

export type Failure={error:unknown};
type Props={resetKey?:string;fallback:(failure:Failure,retry:()=>void)=>ReactNode;children:ReactNode};
type State={failure:Failure|null;resetKey?:string};

/** Contains a render crash. A new `resetKey` (the route) clears it, so other pages stay reachable. */
export class AppErrorBoundary extends Component<Props,State>{
  state:State={failure:null,resetKey:this.props.resetKey};
  // Wrapped, because `throw undefined` is a crash too.
  static getDerivedStateFromError(error:unknown):Pick<State,'failure'>{return {failure:{error}};}
  static getDerivedStateFromProps(props:Pick<Props,'resetKey'>,state:State):State|null{return props.resetKey===state.resetKey?null:{failure:null,resetKey:props.resetKey};}
  retry=()=>{
    if(needsDocumentReload(this.state.failure?.error))window.location.reload();
    else this.setState({failure:null});
  };
  render(){return this.state.failure?this.props.fallback(this.state.failure,this.retry):this.props.children;}
}
