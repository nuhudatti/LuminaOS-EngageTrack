document.getElementById('open-dashboard').addEventListener('click', () => {
  chrome.tabs.create({url: 'http://localhost:5000'});
});

document.getElementById('download-report').addEventListener('click', () => {
  chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, {action: "downloadReport"});
  });
});