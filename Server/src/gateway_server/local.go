package gateway_server

import (
	"net/http"
	"net/url"
)

// LocalActor hosts Mixture's actor and gateway in the same process.
// The caller consumes the packet before returning it to the gateway pool.
var localActor func([]byte, uint32)
var localDisconnect func(uint32)

func LocalActor(handle func([]byte, uint32), disconnect func(uint32)) http.Handler {
	localActor, localDisconnect = handle, disconnect
	GateInfo.maxConnSize = 512
	GateInfo.streamBufferDealWay = 1
	GateInfo.workMode = "ws"
	GateInfo.protocol = "protobuf"
	ClientDenyList = &DenyListStore{strikes: make(map[string]DenyListStrike), bans: make(map[string]DenyListBan), pending: make(map[string]DenyListBan), changed: make(chan struct{}, 1)}
	upgrade.CheckOrigin = func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		if origin == "" {
			return true
		}
		u, err := url.Parse(origin)
		return err == nil && u.Host == r.Host && (u.Scheme == "http" || u.Scheme == "https")
	}
	return http.HandlerFunc(DoUpgradeWS)
}
