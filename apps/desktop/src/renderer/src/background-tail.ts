import {create} from "zustand";

export const backgroundTail=create<{time:number|null;playing:boolean}>(()=>({time:null,playing:false}));
