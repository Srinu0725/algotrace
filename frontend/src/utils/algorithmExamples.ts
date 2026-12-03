export const algorithmExamples = [
  {
    "name": "Bubble sort",
    "code": "a = [5, 3, 8, 1, 2]\nfor i in range(len(a)):\n    for j in range(len(a)-i-1):\n        if a[j] > a[j+1]:\n            a[j], a[j+1] = a[j+1], a[j]\nprint(a)\n"
  },
  {
    "name": "Insertion sort",
    "code": "a = [5, 3, 8, 1, 2]\nfor i in range(1, len(a)):\n    key = a[i]\n    j = i-1\n    while j >= 0 and a[j] > key:\n        a[j+1] = a[j]\n        j -= 1\n    a[j+1] = key\nprint(a)\n"
  },
  {
    "name": "Linear search",
    "code": "a = [4, 9, 2, 7]\ntarget = 2\nfound = -1\nfor i in range(len(a)):\n    if a[i] == target:\n        found = i\n        break\nprint(found)\n"
  },
  {
    "name": "Binary search",
    "code": "a = [1, 3, 5, 7, 9, 11]\ntarget = 9\nleft, right = 0, len(a)-1\nfound = -1\nwhile left <= right:\n    mid = (left+right)//2\n    if a[mid] == target:\n        found = mid\n        break\n    if a[mid] < target:\n        left = mid+1\n    else:\n        right = mid-1\nprint(found)\n"
  },
  {
    "name": "Two pointers",
    "code": "a = [1, 2, 4, 6, 9]\nleft, right = 0, len(a)-1\nwhile left < right:\n    total = a[left]+a[right]\n    if total == 8:\n        print(left, right)\n        break\n    if total < 8:\n        left += 1\n    else:\n        right -= 1\n"
  },
  {
    "name": "Sliding window",
    "code": "a = [2, 1, 5, 3, 2]\nk = 3\nleft = 0\nwindow = best = 0\nfor right in range(len(a)):\n    window += a[right]\n    if right-left+1 > k:\n        window -= a[left]\n        left += 1\n    if right-left+1 == k:\n        best = max(best, window)\nprint(best)\n"
  },
  {
    "name": "Breadth-first search",
    "code": "from collections import deque\ngraph = {\"A\":[\"B\",\"C\"],\"B\":[\"D\"],\"C\":[\"D\"],\"D\":[]}\nalgotrace_views = {\"graph\":\"graph\", \"queue\":\"queue\"}\nqueue = deque([\"A\"])\nvisited = {\"A\"}\nalgotrace_visited = visited\norder = []\nwhile queue:\n    node = queue.popleft()\n    algotrace_vertex = node\n    order.append(node)\n    for neighbor in graph[node]:\n        if neighbor not in visited:\n            visited.add(neighbor)\n            queue.append(neighbor)\nprint(order)\n"
  },
  {
    "name": "Depth-first search",
    "code": "graph = {\"A\":[\"B\",\"C\"],\"B\":[\"D\"],\"C\":[\"D\"],\"D\":[]}\nalgotrace_views = {\"graph\":\"graph\", \"stack\":\"stack\"}\nstack = [\"A\"]\nvisited = set()\nalgotrace_visited = visited\norder = []\nwhile stack:\n    node = stack.pop()\n    algotrace_vertex = node\n    if node in visited:\n        continue\n    visited.add(node)\n    order.append(node)\n    stack.extend(reversed(graph[node]))\nprint(order)\n"
  },
  {
    "name": "Dijkstra shortest paths",
    "code": "import heapq\ngraph = {\"A\":{\"B\":4,\"C\":1},\"B\":{\"D\":1},\"C\":{\"B\":2,\"D\":5},\"D\":{}}\nalgotrace_views = {\"graph\":\"graph\", \"heap\":\"heap\"}\ndist = {\"A\":0}\nheap = [(0,\"A\")]\nwhile heap:\n    cost, node = heapq.heappop(heap)\n    algotrace_vertex = node\n    if cost != dist[node]:\n        continue\n    for neighbor, weight in graph[node].items():\n        new = cost+weight\n        if new < dist.get(neighbor, float(\"inf\")):\n            dist[neighbor] = new\n            heapq.heappush(heap, (new,neighbor))\nprint(dist)\n"
  },
  {
    "name": "Inorder tree traversal",
    "code": "class Node:\n    def __init__(self, value, left=None, right=None):\n        self.value = value\n        self.left = left\n        self.right = right\nroot = Node(2, Node(1), Node(3))\norder = []\ndef walk(node):\n    if node is None:\n        return\n    walk(node.left)\n    order.append(node.value)\n    walk(node.right)\nwalk(root)\nprint(order)\n"
  },
  {
    "name": "Knapsack dynamic programming",
    "code": "weights = [1, 3, 4]\nvalues = [15, 20, 30]\ncapacity = 4\ndp = [[0]*(capacity+1) for _ in range(len(weights)+1)]\nfor i in range(1,len(weights)+1):\n    for w in range(capacity+1):\n        dp[i][w] = dp[i-1][w]\n        if weights[i-1] <= w:\n            dp[i][w] = max(dp[i][w], values[i-1]+dp[i-1][w-weights[i-1]])\nprint(dp[-1][-1])\n"
  },
  {
    "name": "Backtracking subsets",
    "code": "a = [1, 2, 3]\npath = []\nresult = []\nalgotrace_views = {\"path\":\"stack\"}\ndef search(i):\n    if i == len(a):\n        result.append(path.copy())\n        return\n    path.append(a[i])\n    search(i+1)\n    path.pop()\n    search(i+1)\nsearch(0)\nprint(result)\n"
  }
]
