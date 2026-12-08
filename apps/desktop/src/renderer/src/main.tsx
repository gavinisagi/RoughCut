import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

import {detectModels} from "./model-health";
import {httpReviewConfig,useStore} from "./store";

import {initializeInterfaceLanguage} from "./interface-language";

initializeInterfaceLanguage();
detectModels(httpReviewConfig(useStore.getState().settings));
useStore.subscribe((next,previous)=>{
  const a=next.settings,b=previous.settings;
  if(a.llmKey!==b.llmKey||a.llmModel!==b.llmModel||a.llmBaseUrl!==b.llmBaseUrl)detectModels(httpReviewConfig(a));
});
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
