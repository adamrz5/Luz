'use strict';
// Preserve the last value of each visual control; discrete commands flush this barrier first.
globalThis.LuzVisualBuffer=class VisualBuffer {
 constructor(emit,delay=155){this.emit=emit;this.delay=delay;this.pending=new Map();this.timer=null;}
 get hasPending(){return this.pending.size>0;}
 push(action){this.pending.delete(action.kind);this.pending.set(action.kind,action);if(this.timer===null)this.timer=setTimeout(()=>this.flush(),this.delay);}
 flush(){clearTimeout(this.timer);this.timer=null;const actions=[...this.pending.values()];this.pending.clear();for(const action of actions)this.emit(action);}
};
globalThis.LuzCommandQueue=class CommandQueue {
 constructor(send){this.send=send;this.pending=[];this.active=false;this.waiters=[];}
 push(command,key=null){return new Promise((resolve,reject)=>{let entry={command,key,listeners:[{resolve,reject}]};if(key!==null){for(let index=this.pending.length-1;index>=0;index--){const prior=this.pending[index];if(prior.key===null)break;if(prior.key===key){entry.listeners.unshift(...prior.listeners);this.pending.splice(index,1);break;}}}this.pending.push(entry);this.drain();});}
 async drain(){if(this.active)return;this.active=true;while(this.pending.length){const entry=this.pending.shift();try{const result=await this.send(entry.command);for(const listener of entry.listeners)listener.resolve(result);}catch(error){for(const listener of entry.listeners)listener.reject(error);}}this.active=false;for(const resolve of this.waiters.splice(0))resolve();}
 idle(){return this.active||this.pending.length?new Promise(resolve=>this.waiters.push(resolve)):Promise.resolve();}
};
