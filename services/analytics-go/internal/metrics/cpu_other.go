//go:build !linux && !darwin && !freebsd

package metrics

func processCPUSeconds() *float64 { return nil }
