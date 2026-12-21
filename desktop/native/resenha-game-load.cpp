#include <windows.h>
#include <d3dkmthk.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <vector>

// Sample cumulative WDDM engine times, without opening a handle to the game.
// Use the busiest engine rather than summing simultaneous work across GPUs.
struct Engine {
    LUID adapter;
    ULONG index;
    LONGLONG previous = -1;
};
static std::vector<Engine> engines() {
    std::vector<Engine> result;
    D3DKMT_ENUMADAPTERS adapters{};
    if (D3DKMTEnumAdapters(&adapters) < 0) return result;
    for (UINT i = 0; i < adapters.NumAdapters; ++i) {
        const auto& adapter = adapters.Adapters[i];
        D3DKMT_QUERYSTATISTICS stats{};
        stats.Type = D3DKMT_QUERYSTATISTICS_ADAPTER;
        stats.AdapterLuid = adapter.AdapterLuid;
        if (D3DKMTQueryStatistics(&stats) >= 0) {
            auto count = stats.QueryResult.AdapterInformation.NodeCount;
            for (ULONG n = 0; n < count && n < 64; ++n) result.push_back({adapter.AdapterLuid, n});
        }
        D3DKMT_CLOSEADAPTER close{adapter.hAdapter};
        D3DKMTCloseAdapter(&close);
    }
    return result;
}
static int sample(std::vector<Engine>& nodes, ULONGLONG elapsedMs) {
    double peak = -1;
    for (auto& node : nodes) {
        D3DKMT_QUERYSTATISTICS stats{};
        stats.Type = D3DKMT_QUERYSTATISTICS_NODE;
        stats.AdapterLuid = node.adapter;
        stats.QueryNode.NodeId = node.index;
        if (D3DKMTQueryStatistics(&stats) < 0) {
            node.previous = -1;
            continue;
        }
        const auto now = stats.QueryResult.NodeInformation.GlobalInformation.RunningTime.QuadPart;
        if (elapsedMs && node.previous >= 0 && now >= node.previous) {
            // RunningTime is in 100 ns ticks on Windows 10/11.
            double percent = (now - node.previous) / (100.0 * elapsedMs);
            if (percent <= 105) peak = std::max(peak, percent);
        }
        node.previous = now;
    }
    return static_cast<int>(std::round(std::min(100.0, peak)));
}

static ULONGLONG ticks(FILETIME time) {
    return (static_cast<ULONGLONG>(time.dwHighDateTime) << 32) | time.dwLowDateTime;
}

int main(int argc, char** argv) {
    if (argc != 2) return 1;
    HANDLE parent = OpenProcess(SYNCHRONIZE, FALSE, strtoul(argv[1], nullptr, 10));
    if (!parent) return 1;
    SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS);
    auto nodes = engines();
    auto last = GetTickCount64();
    sample(nodes, 0);
    FILETIME idle{}, kernel{}, user{};
    bool valid = GetSystemTimes(&idle, &kernel, &user);
    while (WaitForSingleObject(parent, 2000) == WAIT_TIMEOUT) {
        const auto oldTotal = ticks(kernel) + ticks(user);
        const auto oldIdle = ticks(idle);
        const bool ok = GetSystemTimes(&idle, &kernel, &user);
        const auto total = ticks(kernel) + ticks(user) - oldTotal;
        const auto idleDelta = ticks(idle) - oldIdle;
        const int cpu = valid && ok && total && idleDelta <= total
            ? static_cast<int>(std::round(100.0 * (total - idleDelta) / total)) : -1;
        valid = ok;
        auto now = GetTickCount64();
        const int graphics = sample(nodes, now - last);
        last = now;
        if (printf("%d %d\n", cpu, graphics) < 0 || fflush(stdout) != 0) break;
    }
    CloseHandle(parent);
    return 0;
}
