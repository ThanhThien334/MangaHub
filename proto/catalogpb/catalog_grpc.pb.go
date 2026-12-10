package catalogpb

import (
	context "context"
	grpc "google.golang.org/grpc"
	codes "google.golang.org/grpc/codes"
	status "google.golang.org/grpc/status"
)

const _ = grpc.SupportPackageIsVersion9

const (
	Catalog_SearchManga_FullMethodName    = "/catalog.v1.Catalog/SearchManga"
	Catalog_GetManga_FullMethodName       = "/catalog.v1.Catalog/GetManga"
	Catalog_UpdateChapters_FullMethodName = "/catalog.v1.Catalog/UpdateChapters"
)

type CatalogClient interface {
	SearchManga(ctx context.Context, in *SearchMangaRequest, opts ...grpc.CallOption) (*SearchMangaResponse, error)
	GetManga(ctx context.Context, in *GetMangaRequest, opts ...grpc.CallOption) (*Manga, error)
	UpdateChapters(ctx context.Context, in *UpdateChaptersRequest, opts ...grpc.CallOption) (*UpdateChaptersResponse, error)
}

type catalogClient struct {
	cc grpc.ClientConnInterface
}

func NewCatalogClient(cc grpc.ClientConnInterface) CatalogClient {
	return &catalogClient{cc}
}

func (c *catalogClient) SearchManga(ctx context.Context, in *SearchMangaRequest, opts ...grpc.CallOption) (*SearchMangaResponse, error) {
	cOpts := append([]grpc.CallOption{grpc.StaticMethod()}, opts...)
	out := new(SearchMangaResponse)
	err := c.cc.Invoke(ctx, Catalog_SearchManga_FullMethodName, in, out, cOpts...)
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (c *catalogClient) GetManga(ctx context.Context, in *GetMangaRequest, opts ...grpc.CallOption) (*Manga, error) {
	cOpts := append([]grpc.CallOption{grpc.StaticMethod()}, opts...)
	out := new(Manga)
	err := c.cc.Invoke(ctx, Catalog_GetManga_FullMethodName, in, out, cOpts...)
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (c *catalogClient) UpdateChapters(ctx context.Context, in *UpdateChaptersRequest, opts ...grpc.CallOption) (*UpdateChaptersResponse, error) {
	cOpts := append([]grpc.CallOption{grpc.StaticMethod()}, opts...)
	out := new(UpdateChaptersResponse)
	err := c.cc.Invoke(ctx, Catalog_UpdateChapters_FullMethodName, in, out, cOpts...)
	if err != nil {
		return nil, err
	}
	return out, nil
}

type CatalogServer interface {
	SearchManga(context.Context, *SearchMangaRequest) (*SearchMangaResponse, error)
	GetManga(context.Context, *GetMangaRequest) (*Manga, error)
	UpdateChapters(context.Context, *UpdateChaptersRequest) (*UpdateChaptersResponse, error)
	mustEmbedUnimplementedCatalogServer()
}

type UnimplementedCatalogServer struct{}

func (UnimplementedCatalogServer) SearchManga(context.Context, *SearchMangaRequest) (*SearchMangaResponse, error) {
	return nil, status.Error(codes.Unimplemented, "method SearchManga not implemented")
}
func (UnimplementedCatalogServer) GetManga(context.Context, *GetMangaRequest) (*Manga, error) {
	return nil, status.Error(codes.Unimplemented, "method GetManga not implemented")
}
func (UnimplementedCatalogServer) UpdateChapters(context.Context, *UpdateChaptersRequest) (*UpdateChaptersResponse, error) {
	return nil, status.Error(codes.Unimplemented, "method UpdateChapters not implemented")
}
func (UnimplementedCatalogServer) mustEmbedUnimplementedCatalogServer() {}
func (UnimplementedCatalogServer) testEmbeddedByValue()                 {}

type UnsafeCatalogServer interface {
	mustEmbedUnimplementedCatalogServer()
}

func RegisterCatalogServer(s grpc.ServiceRegistrar, srv CatalogServer) {

	if t, ok := srv.(interface{ testEmbeddedByValue() }); ok {
		t.testEmbeddedByValue()
	}
	s.RegisterService(&Catalog_ServiceDesc, srv)
}

func _Catalog_SearchManga_Handler(srv interface{}, ctx context.Context, dec func(interface{}) error, interceptor grpc.UnaryServerInterceptor) (interface{}, error) {
	in := new(SearchMangaRequest)
	if err := dec(in); err != nil {
		return nil, err
	}
	if interceptor == nil {
		return srv.(CatalogServer).SearchManga(ctx, in)
	}
	info := &grpc.UnaryServerInfo{
		Server:     srv,
		FullMethod: Catalog_SearchManga_FullMethodName,
	}
	handler := func(ctx context.Context, req interface{}) (interface{}, error) {
		return srv.(CatalogServer).SearchManga(ctx, req.(*SearchMangaRequest))
	}
	return interceptor(ctx, in, info, handler)
}

func _Catalog_GetManga_Handler(srv interface{}, ctx context.Context, dec func(interface{}) error, interceptor grpc.UnaryServerInterceptor) (interface{}, error) {
	in := new(GetMangaRequest)
	if err := dec(in); err != nil {
		return nil, err
	}
	if interceptor == nil {
		return srv.(CatalogServer).GetManga(ctx, in)
	}
	info := &grpc.UnaryServerInfo{
		Server:     srv,
		FullMethod: Catalog_GetManga_FullMethodName,
	}
	handler := func(ctx context.Context, req interface{}) (interface{}, error) {
		return srv.(CatalogServer).GetManga(ctx, req.(*GetMangaRequest))
	}
	return interceptor(ctx, in, info, handler)
}

func _Catalog_UpdateChapters_Handler(srv interface{}, ctx context.Context, dec func(interface{}) error, interceptor grpc.UnaryServerInterceptor) (interface{}, error) {
	in := new(UpdateChaptersRequest)
	if err := dec(in); err != nil {
		return nil, err
	}
	if interceptor == nil {
		return srv.(CatalogServer).UpdateChapters(ctx, in)
	}
	info := &grpc.UnaryServerInfo{
		Server:     srv,
		FullMethod: Catalog_UpdateChapters_FullMethodName,
	}
	handler := func(ctx context.Context, req interface{}) (interface{}, error) {
		return srv.(CatalogServer).UpdateChapters(ctx, req.(*UpdateChaptersRequest))
	}
	return interceptor(ctx, in, info, handler)
}

var Catalog_ServiceDesc = grpc.ServiceDesc{
	ServiceName: "catalog.v1.Catalog",
	HandlerType: (*CatalogServer)(nil),
	Methods: []grpc.MethodDesc{
		{
			MethodName: "SearchManga",
			Handler:    _Catalog_SearchManga_Handler,
		},
		{
			MethodName: "GetManga",
			Handler:    _Catalog_GetManga_Handler,
		},
		{
			MethodName: "UpdateChapters",
			Handler:    _Catalog_UpdateChapters_Handler,
		},
	},
	Streams:  []grpc.StreamDesc{},
	Metadata: "catalog.proto",
}
