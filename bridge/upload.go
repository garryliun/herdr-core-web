package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const maxUpload = 64 << 20

func (s *Server) handleUpload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload)
	if err := r.ParseMultipartForm(maxUpload); err != nil {
		httpErr(w, err)
		return
	}
	home, _ := os.UserHomeDir()
	dir := os.Getenv("HERDR_WEB_UPLOAD_DIR")
	if dir == "" {
		dir = filepath.Join(home, ".local/share/herdr-core-web/uploads")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		httpErr(w, err)
		return
	}
	var paths []string
	files := r.MultipartForm.File["files"]
	if len(files) == 0 {
		httpErr(w, errors.New("no files uploaded"))
		return
	}
	for _, fh := range files {
		name := filepath.Base(fh.Filename)
		if name == "" || name == "." || strings.ContainsAny(name, "\x00\n\r") {
			continue
		}
		path := uniqueUploadPath(dir, name)
		src, err := fh.Open()
		if err != nil {
			httpErr(w, err)
			return
		}
		dst, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			src.Close()
			httpErr(w, err)
			return
		}
		_, copyErr := io.Copy(dst, io.LimitReader(src, maxUpload))
		closeErr := dst.Close()
		src.Close()
		if copyErr != nil || closeErr != nil {
			httpErr(w, errors.New("could not save upload"))
			return
		}
		paths = append(paths, path)
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"paths": paths})
}

func uniqueUploadPath(dir, name string) string {
	path := filepath.Join(dir, name)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return path
	}
	ext := filepath.Ext(name)
	base := strings.TrimSuffix(name, ext)
	return filepath.Join(dir, base+"-"+time.Now().Format("20060102-150405.000")+ext)
}
