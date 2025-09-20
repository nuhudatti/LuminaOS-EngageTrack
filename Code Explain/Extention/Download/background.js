// Background script for handling messages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getStatus") {
    sendResponse({isCapturing: false});
  }
  return true;
});