n, m = map(int, input().split())

dist = [[float('inf')] * n for _ in range(n)]
for i in range(n):
    dist[i][i] = 0

for _ in range(m):
    u, v, w = map(int, input().split())
    u -= 1
    v -= 1
    dist[u][v] = w
    dist[v][u] = w

for k in range(n):
    for u in range(n):
        for v in range(n):
            dist[u][v] = min(dist[u][v], dist[u][k] + dist[k][v])

best_b = 0
best_max = max(dist[0])

for i in range(1, n):
    farthest = max(dist[i])
    if farthest < best_max:
        best_max = farthest
        best_b = i

print(best_b + 1)
