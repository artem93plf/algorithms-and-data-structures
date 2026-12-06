n = int(input())

graph = []

for _ in range(n):
    row = list(map(int, input().split()))
    graph.append(row)

dist = [[float('inf')] * n for _ in range(n)]

for i in range(n):
    graph[i][i] = 0

for i in range(n):
    for j in range(n):
        dist[i][j] = graph[i][j]

for v in range(n):
    for i in range(n):
        for j in range(n):
            dist[i][j] = min(dist[i][j], dist[i][v] + dist[v][j])

flag = False

for i in range(n):
    if dist[i][i] < 0:
        flag = True
        print(-1)
        break

ans = float('inf')
for i in range(n):
    for j in range(n):
        if j != i: 
            ans = min(ans, dist[i][j])
if not flag:
    print(ans)