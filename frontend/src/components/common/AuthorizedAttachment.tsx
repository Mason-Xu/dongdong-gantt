import React, { useEffect, useState } from 'react';
import { Box, Link } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { fetchAttachmentBlob } from '../../api/client';

function useAttachmentObjectUrl(path: string): string | null {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let nextUrl: string | null = null;
    setObjectUrl(null);

    fetchAttachmentBlob(path)
      .then((blob) => {
        if (!active) return;
        nextUrl = URL.createObjectURL(blob);
        setObjectUrl(nextUrl);
      })
      .catch(() => {
        if (active) setObjectUrl(null);
      });

    return () => {
      active = false;
      if (nextUrl) URL.revokeObjectURL(nextUrl);
    };
  }, [path]);

  return objectUrl;
}

interface AuthorizedImageProps {
  path: string;
  alt: string;
  sx?: SxProps<Theme>;
  onOpen?: (objectUrl: string) => void;
}

export const AuthorizedImage: React.FC<AuthorizedImageProps> = ({ path, alt, sx, onOpen }) => {
  const objectUrl = useAttachmentObjectUrl(path);
  return (
    <Box
      component="img"
      src={objectUrl || undefined}
      alt={alt}
      onClick={() => objectUrl && onOpen?.(objectUrl)}
      sx={sx}
    />
  );
};

interface AuthorizedFileLinkProps {
  path: string;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof Link>['variant'];
  sx?: SxProps<Theme>;
}

export const AuthorizedFileLink: React.FC<AuthorizedFileLinkProps> = ({
  path,
  children,
  variant,
  sx,
}) => {
  const objectUrl = useAttachmentObjectUrl(path);
  return (
    <Link
      href={objectUrl || undefined}
      target="_blank"
      rel="noreferrer"
      variant={variant}
      onClick={(event) => {
        if (!objectUrl) event.preventDefault();
      }}
      sx={sx}
    >
      {children}
    </Link>
  );
};
