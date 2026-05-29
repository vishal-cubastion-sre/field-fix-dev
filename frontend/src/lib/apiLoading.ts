type ApiLoadingListener = () => void;

let activeRequestCount = 0;
const listeners = new Set<ApiLoadingListener>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

export function beginApiRequest() {
  activeRequestCount += 1;
  notifyListeners();
}

export function endApiRequest() {
  if (activeRequestCount > 0) {
    activeRequestCount -= 1;
  } else {
    activeRequestCount = 0;
  }
  notifyListeners();
}

export function isApiLoading() {
  return activeRequestCount > 0;
}

export function subscribeApiLoading(listener: ApiLoadingListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}


